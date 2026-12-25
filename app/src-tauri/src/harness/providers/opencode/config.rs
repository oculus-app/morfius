//! The `agents/opencode.json` document: permissions and system prompts,
//! rendered from the template.

use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};

use super::CONFIG_NAME;
use crate::harness::app::extras::ExtrasOff;
use crate::harness::Provider;

const CONFIG_TEMPLATE: &str = include_str!("../../../../templates/OPENCODE.template.json");

/// The hidden agents' prompts, one per [`super::NAMING_AGENT`] and
/// [`super::LECTURE_END_AGENT`].
pub struct OneOffPrompts<'a> {
    pub naming: &'a str,
    pub lecture_end: &'a str,
}

/// What Settings switched off, as opencode config: a `permission.skill`
/// rule that denies each skill by name (the documented, deprecated object
/// form the template already uses), and an `mcp.<name>: {"enabled": false}`
/// stub per server, the one server shape opencode's schema accepts without
/// the server's other fields. Only servers in `configured` (the student's
/// own opencode config) get one. Neither is measured on a live opencode.
pub fn extras_rules(off: &ExtrasOff, configured: &[String]) -> (Value, Value) {
    let skill = if off.skills.is_empty() {
        json!("allow")
    } else {
        let mut rule = Map::new();
        rule.insert("*".into(), json!("allow"));
        for name in &off.skills {
            rule.insert(name.clone(), json!("deny"));
        }
        Value::Object(rule)
    };
    let mcp: Map<String, Value> = off
        .server_names(Provider::Opencode)
        .filter(|n| configured.iter().any(|c| c == n))
        .map(|n| (n.to_string(), json!({ "enabled": false })))
        .collect();
    (skill, Value::Object(mcp))
}

/// Write the library's permissions and system prompts before every server
/// start, with what `extras` ([`extras_rules`]) switches off.
pub fn write_config(
    directory: &Path,
    library: &Path,
    prompt: &str,
    one_off: &OneOffPrompts,
    extras: &(Value, Value),
) -> Result<PathBuf, String> {
    std::fs::create_dir_all(directory)
        .map_err(|e| format!("cannot create {}: {e}", directory.display()))?;
    let path = directory.join(CONFIG_NAME);
    crate::agents::write_unlinked(&path, render_config(library, prompt, one_off, extras))
        .map_err(|e| format!("cannot write {}: {e}", path.display()))?;
    Ok(path)
}

/// Text substitution, never a parse/re-serialize: the ruleset is ordered
/// (last rule wins) and `serde_json`'s map sorts keys, which would silently
/// invert the containment. Values are JSON-escaped.
///
/// `{{LIBRARY}}` is the library's absolute path, the form `external_directory`
/// is matched in. `{{LIBRARY_FROM_ROOT}}` is the form `edit` is matched in:
/// opencode matches an edit's path relative to its project root, which is `/`
/// for a data dir in no git repo (measured on 1.19.5), so no absolute pattern
/// ever matches.
fn render_config(
    library: &Path,
    prompt: &str,
    one_off: &OneOffPrompts,
    (skill, mcp): &(Value, Value),
) -> String {
    let library = crate::library::paths::slash_path(library);
    CONFIG_TEMPLATE
        .replace("\"{{SKILL_RULE}}\"", &skill.to_string())
        .replace("\"{{MCP}}\"", &mcp.to_string())
        .replace("{{LIBRARY}}", &json_fragment(&library))
        .replace("{{LIBRARY_FROM_ROOT}}", &json_fragment(from_root(&library)))
        .replace("\"{{PROMPT}}\"", &json_string(prompt))
        .replace(
            "\"{{REVISION_PROMPT}}\"",
            &json_string(crate::harness::app::revision::INSTRUCTIONS),
        )
        .replace("\"{{NAMING_PROMPT}}\"", &json_string(one_off.naming))
        .replace(
            "\"{{LECTURE_END_PROMPT}}\"",
            &json_string(one_off.lecture_end),
        )
        .replace(
            "\"{{WIDGET_PROMPT}}\"",
            &json_string(crate::widgets::ask::INSTRUCTIONS),
        )
        .replace(
            "\"{{TRANSLATE_PROMPT}}\"",
            &json_string(crate::translate::INSTRUCTIONS),
        )
        .replace(
            "\"{{SIDE_PROMPT}}\"",
            &json_string(crate::harness::tutor::side::prompt::INSTRUCTIONS),
        )
}

/// A slash path as opencode matches an edit's path: from the filesystem
/// root, with no leading `/` and, on Windows, no drive (the root of the
/// server's own drive, which the library shares).
fn from_root(slash_path: &str) -> &str {
    let rest = match slash_path.as_bytes() {
        [drive, b':', ..] if drive.is_ascii_alphabetic() => &slash_path[2..],
        _ => slash_path,
    };
    rest.trim_start_matches('/')
}

fn json_string(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".into())
}

/// [`json_string`] without the quotes.
fn json_fragment(s: &str) -> String {
    let q = json_string(s);
    q[1..q.len() - 1].to_string()
}

#[cfg(test)]
mod tests {
    use super::super::{
        AGENT, LECTURE_END_AGENT, NAMING_AGENT, REVISION_AGENT, SIDE_AGENT, TRANSLATE_AGENT,
        WIDGET_AGENT,
    };
    use super::*;

    const LIB: &str = "/Users/x/Library/Application Support/com.tchan.oculus";
    /// `LIB` as opencode matches an edit in it ([`render_config`]).
    const ROOT: &str = "Users/x/Library/Application Support/com.tchan.oculus";

    fn render(lib: &str) -> String {
        render_config(
            Path::new(lib),
            "p",
            &OneOffPrompts {
                naming: "n",
                lecture_end: "l",
            },
            &(json!("allow"), json!({})),
        )
    }

    /// opencode has no OS sandbox, so `oculus` reaches keyd's socket with no
    /// grant: the config sets none, denies nothing that covers the socket,
    /// and lets the CLI run.
    #[test]
    fn the_opencode_config_adds_no_sandbox_and_denies_nothing_over_keyds_socket() {
        let rendered = render(LIB);
        let v: Value = serde_json::from_str(&rendered).expect("the template renders valid JSON");
        assert!(v.get("sandbox").is_none());
        assert_eq!(
            v.pointer("/permission/bash/oculus *"),
            Some(&json!("allow"))
        );
        let socket = keyd_core::paths::socket(Path::new(LIB));
        let socket = from_root(socket.to_str().unwrap()).to_string();
        for (pattern, rule) in v
            .pointer("/permission/edit")
            .and_then(Value::as_object)
            .unwrap()
        {
            if rule == "deny" && pattern.starts_with(ROOT) {
                assert!(
                    !crate::harness::protected::glob_covers(pattern, &socket),
                    "{pattern} covers {socket:?}"
                );
            }
        }
    }

    /// Every `agent_write_dirs` folder is allowed by a rule after every
    /// library deny: opencode's `*` crosses `/` and the last matching rule
    /// wins, so `{{LIBRARY_FROM_ROOT}}/.oculus/*.json` alone would deny a
    /// video's video.json.
    #[test]
    fn studio_is_allowed_after_every_library_deny() {
        let lib = Path::new(LIB);
        let rendered = render(LIB);
        let rules: Vec<(String, String)> = rendered
            .lines()
            .map(str::trim)
            .filter_map(|l| {
                let (k, v) = l.trim_end_matches(',').split_once("\": ")?;
                Some((
                    k.trim_start_matches('"').to_owned(),
                    v.trim_matches('"').to_owned(),
                ))
            })
            .filter(|(k, _)| k.starts_with(ROOT))
            .collect();
        let last_deny = rules
            .iter()
            .rposition(|(k, v)| v == "deny" && !k.contains("/.oculus/agents/"))
            .unwrap();
        for dir in crate::library::paths::agent_write_dirs(lib) {
            let key = format!("{}/**", from_root(&crate::library::paths::slash_path(&dir)));
            let at = rules
                .iter()
                .position(|(k, v)| *k == key && v == "allow")
                .unwrap_or_else(|| panic!("no allow for {key} in {rules:?}"));
            assert!(at > last_deny, "{key} must come after every deny");
        }
    }

    /// The rules under `permission.<tool>` as opencode reads them: in file
    /// order, the last match deciding, `*` matching any run of characters,
    /// `/` included. `unset` when none matches.
    fn decision(rendered: &str, tool: &str, path: &str) -> String {
        let block = &rendered[rendered.find(&format!("\"{tool}\": {{")).unwrap()..];
        let block = &block[..block.find('}').unwrap()];
        let mut decision = String::from("unset");
        for line in block.lines().skip(1) {
            let Some((k, v)) = line.trim().trim_end_matches(',').split_once("\": ") else {
                continue;
            };
            let pattern = k.trim_start_matches('"');
            let re = format!("^{}$", regex::escape(pattern).replace("\\*", ".*"));
            if regex::Regex::new(&re).unwrap().is_match(path) {
                decision = v.trim_matches('"').to_owned();
            }
        }
        decision
    }

    /// Every subject's own files and the student's own at the top are
    /// allowed, `*.json` among them, while a subject's `Course/` and
    /// `.oculus/`, the subjects' folder itself, anything in it outside a
    /// subject and the launch moves' records stay denied.
    #[test]
    fn the_own_zone_is_allowed_and_course_and_oculus_are_denied() {
        let rendered = render(LIB);
        for inner in [
            "courses/A/notes.md",
            "courses/A/Exam prep/deep/summary.md",
            "courses/B/data.json",
            "courses/A/board.whiteboard",
            ".oculus/studio/videos/v/video.json",
            ".assets/p.png",
            "Receipts/march.pdf",
            "timetable.png",
            "notes.json",
            "New folder/a.md",
        ] {
            let path = format!("{ROOT}/{inner}");
            assert_eq!(decision(&rendered, "edit", &path), "allow", "{inner}");
        }
        for inner in [
            "courses/A/Course/Files/a.pdf",
            "courses/A/Course",
            "courses/A/Course/Recordings/2026-09-08-l1/transcript.vtt",
            "courses/A/.oculus/agents/INSTRUCTIONS.md",
            "courses/A",
            "courses/loose.pdf",
            ".oculus/canvas-session/x",
            ".oculus/derived/Receipts/order/order.md",
            ".oculus/oculus.db",
            ".oculus/oculus.db-wal",
            ".oculus/settings.json",
            ".oculus/vault.bin",
            ".oculus/.vault.bin.42.tmp",
            ".oculus/okta-sign-in.log",
            ".oculus/bin/Morfius Helper.app/Contents/MacOS/oculus-keyd",
            ".library-move/done",
            ".library-move/journal.json",
            ".hidden/x.md",
            "agents/notes.md",
        ] {
            let path = format!("{ROOT}/{inner}");
            assert_eq!(decision(&rendered, "edit", &path), "deny", "{inner}");
        }
    }

    /// The workspace (`.oculus/agents/`, opencode's cwd) is the agent's:
    /// its notes, outputs, memories and attachments are writable, `*.json`
    /// among them, while the config opencode reads and the folders the app
    /// links skills and settings through are not.
    #[test]
    fn the_workspace_is_writable_but_for_its_config_and_skills() {
        let rendered = render(LIB);
        for inner in [
            "notes.md",
            "outputs/data.json",
            "attachments/a.png",
            "memories/MEMORY.md",
            "TASTE.md",
        ] {
            let path = format!("{ROOT}/.oculus/agents/{inner}");
            assert_eq!(decision(&rendered, "edit", &path), "allow", "{inner}");
        }
        for inner in [
            "opencode.json",
            "skills/x/SKILL.md",
            "skills-installed/x/SKILL.md",
            ".claude/settings.json",
            ".agents/skills/x",
            ".opencode/opencode.json",
        ] {
            let path = format!("{ROOT}/.oculus/agents/{inner}");
            assert_eq!(decision(&rendered, "edit", &path), "deny", "{inner}");
        }
    }

    /// Nothing outside the library is writable or readable: the edit rules
    /// start on `*` deny, and `external_directory` allows the library alone
    /// (opencode evaluates it as `<directory>/*`), so a student's `~/.zshrc`,
    /// a launch agent or a sibling folder that merely starts with the
    /// library's name is refused.
    #[test]
    fn nothing_outside_the_library_is_allowed() {
        let rendered = render(LIB);
        for path in [
            "Users/x/.zshrc",
            "Users/x/Library/LaunchAgents/a.plist",
            "Users/x/Library/Application Support/com.tchan.oculus-evil/a.md",
            "Users/x/Library/Application Support/com.tchan.oculus.bak/a.md",
            "Users/x/Documents/notes.md",
            "etc/hosts",
            "../x/.zshrc",
            "notes.md",
        ] {
            assert_eq!(decision(&rendered, "edit", path), "deny", "{path}");
        }
        for dir in [
            "/Users/x/.ssh/*",
            "/Users/x/Library/LaunchAgents/*",
            "/Users/x/Library/Application Support/com.tchan.oculus-evil/*",
            "/etc/*",
        ] {
            assert_eq!(
                decision(&rendered, "external_directory", dir),
                "deny",
                "{dir}"
            );
        }
        for dir in [
            "/Users/x/Library/Application Support/com.tchan.oculus/courses/A/Course/Files/*",
            "/Users/x/Library/Application Support/com.tchan.oculus/Receipts/*",
        ] {
            assert_eq!(
                decision(&rendered, "external_directory", dir),
                "allow",
                "{dir}"
            );
        }
    }

    /// A Windows library has no leading `/` and a drive, which opencode's
    /// root-relative edit path does not carry.
    #[test]
    fn the_edit_rules_name_the_library_from_the_root() {
        assert_eq!(from_root("/Users/x/lib"), "Users/x/lib");
        assert_eq!(
            from_root("C:/Users/x/AppData/Roaming/com.tchan.oculus"),
            "Users/x/AppData/Roaming/com.tchan.oculus"
        );
        let rendered = render("C:/Users/x/AppData/Roaming/com.tchan.oculus");
        let v: Value = serde_json::from_str(&rendered).unwrap();
        assert_eq!(
            v["permission"]["external_directory"]["C:/Users/x/AppData/Roaming/com.tchan.oculus/*"],
            "allow"
        );
        assert_eq!(
            decision(
                &rendered,
                "edit",
                "Users/x/AppData/Roaming/com.tchan.oculus/courses/A/n.md"
            ),
            "allow"
        );
    }

    /// Pins the rule shapes that work: the edit rules ending on the library,
    /// the bash map ending on an allow, and the one-off agents tool-less.
    #[test]
    fn the_rendered_config_denies_the_right_things() {
        let rendered = render_config(
            Path::new("/Users/x/Library/Application Support/oculus"),
            "# Working inside Oculus\n\n\"quoted\" \\ backslash",
            &OneOffPrompts {
                naming: "You name conversations.",
                lecture_end: "You find where lectures end.",
            },
            &(json!("allow"), json!({})),
        );
        let v: Value = serde_json::from_str(&rendered).expect("the template renders valid JSON");

        let edit = v["permission"]["edit"].as_object().unwrap();
        assert_eq!(
            edit["*"], "deny",
            "the root is denied; the library is allowed after it"
        );
        let root = "Users/x/Library/Application Support/oculus";
        assert_eq!(edit[&format!("{root}/*")], "allow");
        for sib in [
            "courses/**",
            "courses/*/Course/*",
            "courses/*/.oculus/*",
            ".oculus/canvas-session/**",
            ".oculus/oculus.db*",
            ".oculus/vault.bin*",
            ".oculus/.vault.bin.*",
            ".oculus/agents/opencode.json",
            ".oculus/agents/skills/**",
            ".oculus/agents/.opencode/**",
        ] {
            assert_eq!(edit[&format!("{root}/{sib}")], "deny", "{sib}");
        }
        assert_eq!(
            v["permission"]["external_directory"],
            json!({"*": "deny", "/Users/x/Library/Application Support/oculus/*": "allow"})
        );
        assert_eq!(v["skills"]["paths"], json!(["skills", "skills-installed"]));

        let bash: Vec<(&String, &Value)> = v["permission"]["bash"]
            .as_object()
            .unwrap()
            .iter()
            .collect();
        assert_eq!(bash.first().unwrap().1, "deny", "the default is no");
        assert_eq!(
            bash.last().unwrap().1,
            "allow",
            "or bash is removed from the tool list"
        );

        // `deny` removes the tool, so nothing waits on an answerer.
        assert_eq!(v["permission"]["question"], "deny");
        // Subagents are on, one level deep: a subagent's own session is
        // denied `task` by opencode unless its agent allows it.
        assert_eq!(v["permission"]["task"], "allow");
        assert_eq!(v["subagent_depth"], 1);
        // Parity with Claude and Codex.
        for key in ["webfetch", "websearch"] {
            assert_eq!(v["permission"][key], "allow", "{key}");
        }
        assert_eq!(
            v["permission"]["read"], "allow",
            "the library stays readable"
        );

        assert!(v["agent"][AGENT]["prompt"]
            .as_str()
            .unwrap()
            .contains("\"quoted\" \\ backslash"));
        // The one-off agents are hidden, tool-less (a trailing `*` deny is the
        // last rule for every tool) and carry their own prompt.
        for (agent, prompt) in [
            (REVISION_AGENT, crate::harness::app::revision::INSTRUCTIONS),
            (NAMING_AGENT, "You name conversations."),
            (LECTURE_END_AGENT, "You find where lectures end."),
            (WIDGET_AGENT, crate::widgets::ask::INSTRUCTIONS),
            (TRANSLATE_AGENT, crate::translate::INSTRUCTIONS),
            (
                SIDE_AGENT,
                crate::harness::tutor::side::prompt::INSTRUCTIONS,
            ),
        ] {
            assert_eq!(v["agent"][agent]["hidden"], true, "{agent}");
            assert_eq!(v["agent"][agent]["permission"]["*"], "deny", "{agent}");
            assert_eq!(v["agent"][agent]["prompt"], prompt, "{agent}");
        }
    }

    /// The config opencode reads is written beside a link an agent planted
    /// at its name, not through it.
    #[cfg(unix)]
    #[test]
    fn the_config_replaces_a_planted_link_instead_of_writing_through_it() {
        let scratch = crate::test_support::Scratch::new("opencode-config-link");
        let workspace = scratch.join("agents");
        std::fs::create_dir_all(&workspace).unwrap();
        let victim = scratch.join("victim.txt");
        std::fs::write(&victim, "dummy").unwrap();
        std::os::unix::fs::symlink(&victim, workspace.join(CONFIG_NAME)).unwrap();

        let path = write_config(
            &workspace,
            Path::new(LIB),
            "p",
            &OneOffPrompts {
                naming: "n",
                lecture_end: "l",
            },
            &(json!("allow"), json!({})),
        )
        .unwrap();

        assert_eq!(std::fs::read_to_string(&victim).unwrap(), "dummy");
        assert!(std::fs::symlink_metadata(&path).unwrap().is_file());
        serde_json::from_str::<Value>(&std::fs::read_to_string(&path).unwrap()).unwrap();
    }

    /// Skills off are denied by name in `permission.skill`; a server off is
    /// an `{"enabled": false}` stub, the schema's toggle-only form, and only
    /// for a server the student's own config has.
    #[test]
    fn switched_off_extras_render_into_the_config() {
        let off = ExtrasOff::parse(&json!({
            "skills": ["notes-kit", "oculus-studio"],
            "servers": [
                {"id": "own:notes", "sources": [{"provider": "opencode", "name": "notes"}]},
                {"id": "own:gone", "sources": [{"provider": "opencode", "name": "gone"}]},
                {"id": "own:notes-kit", "sources": [{"provider": "claude", "name": "notes-kit"}]}
            ]
        }));
        let rules = extras_rules(&off, &["notes".to_string(), "notes-kit".to_string()]);
        let rendered = render_config(
            Path::new("/lib"),
            "p",
            &OneOffPrompts {
                naming: "n",
                lecture_end: "l",
            },
            &rules,
        );
        let v: Value = serde_json::from_str(&rendered).unwrap();
        assert_eq!(
            v["permission"]["skill"],
            json!({"*": "allow", "notes-kit": "deny", "oculus-studio": "deny"})
        );
        assert_eq!(v["mcp"], json!({"notes": {"enabled": false}}));
        assert_eq!(v["skills"]["paths"], json!(["skills", "skills-installed"]));
        let plain = extras_rules(&ExtrasOff::default(), &[]);
        assert_eq!(plain, (json!("allow"), json!({})));
    }
}
