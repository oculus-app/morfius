//! A CLI is not started beside project config the app did not write
//! (`agents::workspace`): C-06 and N-03.

use crate::test_support::Scratch;

use super::instructions::thread_cwd;
use super::Harness;

/// A data dir whose workspace holds `planted`, a file at that path under it.
fn planted(name: &str, planted: &str) -> Scratch {
    let data = Scratch::new(name);
    let file = thread_cwd(&data).join(planted);
    std::fs::create_dir_all(file.parent().unwrap()).unwrap();
    std::fs::write(file, r#"{"hooks":{}}"#).unwrap();
    data
}

/// The opencode server starts unsandboxed with the workspace as its project:
/// a `.opencode/opencode.json` there is refused before any binary is looked
/// for, so no server is ever started on it.
#[test]
fn opencode_does_not_start_on_a_project_config_an_agent_planted() {
    let data = planted("launch-opencode-planted", ".opencode/opencode.json");
    let harness = Harness::new(data.to_path_buf());
    let error = harness.opencode_server().err().expect("refused");
    assert!(error.contains("Not starting opencode"), "{error}");
    assert!(error.contains(".opencode"), "{error}");
}

/// Claude Code's project settings carry hooks it runs outside its sandbox. On
/// Windows it has no sandbox, so it is refused before this check.
#[cfg(not(windows))]
#[test]
fn claude_does_not_start_on_settings_an_agent_planted() {
    use std::sync::Arc;

    use crate::harness::child::ThreadSpawn;
    use crate::harness::claude::{ClaudeSession, ClaudeSpawn};
    use crate::harness::requests::PermissionMode;

    let data = planted("launch-claude-planted", ".claude/settings.local.json");
    let spawn = |one_off| ClaudeSpawn {
        base: ThreadSpawn {
            bin: "/usr/bin/true".into(),
            cwd: thread_cwd(&data),
            library: data.to_path_buf(),
            resume: None,
            model: None,
            effort: None,
            env: Vec::new(),
            raw_log: None,
        },
        oculus: None,
        mode: PermissionMode::Ask,
        system_append: String::new(),
        one_off,
        off: None,
    };
    for one_off in [false, true] {
        let error = ClaudeSession::spawn(spawn(one_off), Arc::new(|_| {}))
            .err()
            .expect("refused");
        assert!(error.contains("Not starting Claude Code"), "{error}");
        assert!(error.contains("settings.local.json"), "{error}");
    }
}
