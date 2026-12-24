//! Which people in a course's text are classmates, and the `Student N` each
//! becomes. One `Roster` serves a Canvas course's announcements and an Ed
//! thread; the text it rewrites is plain (`Roster::scrub`) or a parsed HTML or
//! Ed document (`tree::scrub_tree`).
//!
//! Three things are found, none of them guessed:
//! - a roster full name (two words or more), in any case with any whitespace
//!   between its words, standing alone as words, even when markup falls
//!   between the words (`**Ada** Lovelace`, `[Ada](u) Lovelace`);
//! - a mention element naming a user id (`tree::mention_id`);
//! - a link to a user's profile, which is the same thing.
//!
//! A first name on its own is never matched, and neither is a one-word roster
//! name, which is just as likely to be an ordinary word.

mod tree;

#[cfg(test)]
mod tests;

use std::collections::{BTreeMap, HashSet};

use regex::Regex;

pub(crate) use tree::{scrub_fragment, scrub_tree};

#[derive(Default)]
pub(crate) struct Roster {
    /// Classmates by id, each with the spellings of their name.
    names: BTreeMap<i64, Vec<String>>,
    /// Ids that keep their name: the course's staff and the student.
    kept: HashSet<i64>,
    /// Whether `kept` lists every such person, so that a user id in neither
    /// `kept` nor `names` is a classmate. Ed's roster says so; a Canvas
    /// course whose staff could not be listed does not.
    kept_is_complete: bool,
    /// Classmates in the order they were first labelled.
    numbered: Vec<i64>,
    /// `names` as one pattern, built on first use and dropped when it changes.
    pattern: Option<Regex>,
}

impl Roster {
    pub(crate) fn new(kept_is_complete: bool) -> Self {
        Roster {
            kept_is_complete,
            ..Roster::default()
        }
    }

    /// `id` keeps their name from now on, and is not looked for in text.
    pub(crate) fn keep(&mut self, id: i64) {
        self.kept.insert(id);
        if self.names.remove(&id).is_some() {
            self.pattern = None;
        }
    }

    pub(crate) fn keeps(&self, id: i64) -> bool {
        self.kept.contains(&id)
    }

    pub(crate) fn kept_is_complete(&self) -> bool {
        self.kept_is_complete
    }

    /// A classmate's name as it may be written in a post. Ignored for a
    /// person who keeps theirs and for a one-word name.
    pub(crate) fn add(&mut self, id: i64, name: &str) {
        let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
        if self.kept.contains(&id) || name.split(' ').count() < 2 {
            return;
        }
        let spellings = self.names.entry(id).or_default();
        if !spellings.iter().any(|s| fold(s) == fold(&name)) {
            spellings.push(name);
            self.pattern = None;
        }
    }

    /// A classmate's number, handed out on first sight.
    pub(crate) fn number(&mut self, id: i64) -> usize {
        match self.numbered.iter().position(|&s| s == id) {
            Some(i) => i + 1,
            None => {
                self.numbered.push(id);
                self.numbered.len()
            }
        }
    }

    /// Numbers again from 1, keeping the names. One roster serves many
    /// documents, and a number carried over would change whenever a document
    /// is added before another, rewriting it.
    pub(crate) fn restart_numbers(&mut self) {
        self.numbered.clear();
    }

    pub(crate) fn label(&mut self, id: i64) -> String {
        format!("Student {}", self.number(id))
    }

    /// The label a mention of user `id` becomes, or `None` when that person
    /// keeps their name or nothing says they are a classmate.
    pub(crate) fn mention(&mut self, id: i64) -> Option<String> {
        if self.kept.contains(&id) {
            return None;
        }
        (self.names.contains_key(&id) || self.kept_is_complete).then(|| self.label(id))
    }

    /// `text` with every classmate the roster names replaced by their label.
    /// "Ada Lovelace" matches "thanks, ada  lovelace!" and not "Ada Lovelaces".
    pub(crate) fn scrub(&mut self, text: &str) -> String {
        let found = self.find(text);
        if found.is_empty() {
            return text.to_string();
        }
        let mut out = String::with_capacity(text.len());
        let mut from = 0;
        for (start, end, id) in found {
            out.push_str(&text[from..start]);
            out.push_str(&self.label(id));
            from = end;
        }
        out.push_str(&text[from..]);
        out
    }

    /// Every roster name in `text` as `(start, end, id)`, in order.
    fn find(&mut self, text: &str) -> Vec<(usize, usize, i64)> {
        if self.pattern.is_none() {
            self.pattern = self.pattern_of_names();
        }
        let Some(pattern) = &self.pattern else {
            return Vec::new();
        };
        let mut found = Vec::new();
        for m in pattern.find_iter(text) {
            let before = text[..m.start()].chars().next_back();
            let after = text[m.end()..].chars().next();
            let alone = !before.is_some_and(char::is_alphanumeric)
                && !after.is_some_and(char::is_alphanumeric);
            if let Some(id) = alone.then(|| self.id_named(m.as_str())).flatten() {
                found.push((m.start(), m.end(), id));
            }
        }
        found
    }

    /// Whom the roster means by `name`, as it was written in a post.
    fn id_named(&self, name: &str) -> Option<i64> {
        let key = fold(name);
        self.names
            .iter()
            .find(|(_, spellings)| spellings.iter().any(|s| fold(s) == key))
            .map(|(id, _)| *id)
    }

    /// Every spelling, longest first so "Ada Lovelace-Smith" wins over "Ada
    /// Lovelace", words separated by any whitespace.
    fn pattern_of_names(&self) -> Option<Regex> {
        let mut names: Vec<String> = self
            .names
            .values()
            .flatten()
            .map(|name| {
                name.split_whitespace()
                    .map(regex::escape)
                    .collect::<Vec<_>>()
                    .join(r"\s+")
            })
            .collect();
        names.sort_by_key(|n| std::cmp::Reverse(n.len()));
        names.dedup();
        if names.is_empty() {
            return None;
        }
        Regex::new(&format!("(?i){}", names.join("|"))).ok()
    }
}

/// A name as compared: whitespace collapsed, case folded.
fn fold(name: &str) -> String {
    name.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}
