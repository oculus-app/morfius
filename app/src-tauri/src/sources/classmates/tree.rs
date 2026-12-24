//! A parsed document's classmates: mention elements become a label, and a
//! name is found across the markup inside its block, so a name split by a
//! link, bold or a line break is still one name.

use std::collections::HashMap;
use std::sync::OnceLock;

use ego_tree::{NodeId, NodeRef};
use regex::Regex;
use scraper::node::{Element, Node, Text};
use scraper::Html;

use super::Roster;

/// Canvas announcement HTML with every classmate named in it replaced. The
/// input comes back untouched when nothing in it names one.
pub(crate) fn scrub_fragment(roster: &mut Roster, html: &str) -> String {
    let mut doc = Html::parse_fragment(html);
    if !scrub_tree(roster, &mut doc) {
        return html.to_string();
    }
    doc.root_element().inner_html()
}

/// `doc` with its mentions and names replaced, in place. Whether it changed.
pub(crate) fn scrub_tree(roster: &mut Roster, doc: &mut Html) -> bool {
    let mentions = replace_mentions(roster, doc);
    let names = replace_names(roster, doc);
    mentions || names
}

fn replace_mentions(roster: &mut Roster, doc: &mut Html) -> bool {
    let found: Vec<(NodeId, i64)> = doc
        .tree
        .root()
        .descendants()
        .filter_map(|n| match n.value() {
            Node::Element(e) => mention_id(e).map(|id| (n.id(), id)),
            _ => None,
        })
        .collect();
    let mut changed = false;
    for (node, id) in found {
        // A mention inside one already replaced is gone with it.
        if doc.tree.get(node).and_then(|n| n.parent()).is_none() {
            continue;
        }
        let Some(label) = roster.mention(id) else {
            continue;
        };
        let children: Vec<NodeId> = doc
            .tree
            .get(node)
            .unwrap()
            .children()
            .map(|c| c.id())
            .collect();
        for child in children {
            doc.tree.get_mut(child).unwrap().detach();
        }
        *doc.tree.get_mut(node).unwrap().value() = Node::Text(text(&label));
        changed = true;
    }
    changed
}

/// The user a mention element points at: an Ed `<mention user-id>`, a Canvas
/// `class="mention"` or `data-mention` element, or a link to a user's page
/// (`/users/<id>`), which names the same person.
fn mention_id(e: &Element) -> Option<i64> {
    let marked = e.name() == "mention"
        || e.attr("class").is_some_and(|c| {
            c.split_whitespace()
                .any(|t| t.eq_ignore_ascii_case("mention"))
        })
        || ["data-mention", "data-mention-id", "data-user-id"]
            .iter()
            .any(|a| e.attr(a).is_some());
    if marked {
        let id = [
            "user-id",
            "user_id",
            "userid",
            "data-user-id",
            "data-mention-id",
            "data-mention",
            "id",
        ]
        .iter()
        .find_map(|a| e.attr(a)?.trim().parse().ok());
        if id.is_some() {
            return id;
        }
    }
    if marked || matches!(e.name(), "a" | "link" | "edlink") {
        static USER: OnceLock<Regex> = OnceLock::new();
        let user = USER.get_or_init(|| Regex::new(r"/users/(\d+)(?:[/?#]|$)").unwrap());
        return user.captures(e.attr("href")?)?[1].parse().ok();
    }
    None
}

enum Seg {
    Text(NodeId),
    /// A line break: a space between the words either side of it.
    Gap,
}

fn replace_names(roster: &mut Roster, doc: &mut Html) -> bool {
    let mut runs = Vec::new();
    let mut run = Vec::new();
    runs_of(doc.tree.root(), &mut run, &mut runs);
    end_run(&mut run, &mut runs);
    let mut changed = false;
    for run in runs {
        let mut flat = String::new();
        let mut spans: Vec<(usize, usize, Option<NodeId>)> = Vec::new();
        for seg in &run {
            let (piece, node) = match seg {
                Seg::Text(id) => (text_of(doc, *id), Some(*id)),
                Seg::Gap => (" ".to_string(), None),
            };
            spans.push((flat.len(), flat.len() + piece.len(), node));
            flat.push_str(&piece);
        }
        let found = roster.find(&flat);
        if found.is_empty() {
            continue;
        }
        // The first text node a name touches carries its label; the rest of
        // the name is cut out of the others.
        let mut edits: HashMap<NodeId, Vec<(usize, usize, String)>> = HashMap::new();
        for (start, end, id) in found {
            let label = roster.label(id);
            let mut first = true;
            for &(from, to, node) in &spans {
                let (lo, hi) = (from.max(start), to.min(end));
                let Some(node) = node.filter(|_| lo < hi) else {
                    continue;
                };
                let put = if first { label.clone() } else { String::new() };
                first = false;
                edits
                    .entry(node)
                    .or_default()
                    .push((lo - from, hi - from, put));
            }
        }
        for (node, mut list) in edits {
            list.sort_by_key(|e| std::cmp::Reverse(e.0));
            let mut piece = text_of(doc, node);
            for (lo, hi, put) in list {
                piece.replace_range(lo..hi, &put);
            }
            *doc.tree.get_mut(node).unwrap().value() = Node::Text(text(&piece));
            prune_empty(doc, node);
            changed = true;
        }
    }
    changed
}

/// The text nodes of each block, in order. Inline elements (links, bold, a
/// span) stay inside their block's run; any other element ends it.
fn runs_of(node: NodeRef<'_, Node>, run: &mut Vec<Seg>, runs: &mut Vec<Vec<Seg>>) {
    for child in node.children() {
        match child.value() {
            Node::Text(_) => run.push(Seg::Text(child.id())),
            Node::Element(e) => {
                let name = e.name();
                if matches!(name, "script" | "style") {
                    continue;
                }
                if matches!(name, "br" | "break") {
                    run.push(Seg::Gap);
                }
                let inline = is_inline(name);
                if !inline {
                    end_run(run, runs);
                }
                runs_of(child, run, runs);
                if !inline {
                    end_run(run, runs);
                }
            }
            _ => {}
        }
    }
}

fn end_run(run: &mut Vec<Seg>, runs: &mut Vec<Vec<Seg>>) {
    if !run.is_empty() {
        runs.push(std::mem::take(run));
    }
}

/// Elements whose text reads on within the sentence around them: HTML's
/// phrasing tags and Ed's inline marks.
fn is_inline(name: &str) -> bool {
    matches!(
        name,
        "a" | "abbr"
            | "b"
            | "bdi"
            | "bdo"
            | "big"
            | "br"
            | "cite"
            | "code"
            | "data"
            | "del"
            | "dfn"
            | "em"
            | "font"
            | "i"
            | "ins"
            | "kbd"
            | "label"
            | "mark"
            | "q"
            | "s"
            | "samp"
            | "small"
            | "span"
            | "strike"
            | "strong"
            | "sub"
            | "sup"
            | "time"
            | "tt"
            | "u"
            | "var"
            | "wbr"
            | "bold"
            | "italic"
            | "underline"
            | "spoiler"
            | "link"
            | "edlink"
            | "break"
    )
}

/// A text node left empty by a cut goes, and an inline element it leaves
/// empty (a link whose whole text was the name) goes with it.
fn prune_empty(doc: &mut Html, from: NodeId) {
    let mut at = from;
    loop {
        let Some(n) = doc.tree.get(at) else { return };
        let empty = match n.value() {
            Node::Text(t) => t.is_empty(),
            Node::Element(_) => !n.has_children(),
            _ => false,
        };
        if !empty {
            return;
        }
        let parent = n
            .parent()
            .filter(|p| matches!(p.value(), Node::Element(e) if is_inline(e.name())))
            .map(|p| p.id());
        doc.tree.get_mut(at).unwrap().detach();
        match parent {
            Some(p) => at = p,
            None => return,
        }
    }
}

fn text_of(doc: &Html, id: NodeId) -> String {
    doc.tree
        .get(id)
        .and_then(|n| n.value().as_text())
        .map(|t| t.to_string())
        .unwrap_or_default()
}

fn text(s: &str) -> Text {
    Text { text: s.into() }
}
