//! Who a thread's posts are shown as. A thread file goes to whichever AI
//! cloud the student's agent uses, so a classmate's name never enters it:
//! each other student is `Student 1`, `Student 2`, … in the order they first
//! appear in that thread (its author, then its replies as rendered). Teaching
//! staff, as Ed's role metadata marks them, keep their names with `(staff)`;
//! the student's own posts are `You`; an anonymous post stays `Anonymous`.
//! A classmate named inside a title or a post body gets the same label
//! (`Names::scrub`): the full name from the thread's roster, any case.

use std::collections::HashMap;

use regex::Regex;
use serde_json::Value;

/// Ed's course roles (and site roles) that mark teaching staff. Anything
/// else, or no role at all, is a student.
const STAFF_ROLES: &[&str] = &[
    "admin",
    "staff",
    "mentor",
    "tutor",
    "lecturer",
    "instructor",
    "teacher",
    "ta",
];

struct Person {
    name: Option<String>,
    staff: bool,
}

/// One thread's roster and the labels handed out so far.
pub(super) struct Names {
    people: HashMap<i64, Person>,
    /// The student's own Ed user id, when `/api/user` named it.
    me: Option<i64>,
    /// Classmates in the order they were first labelled.
    students: Vec<i64>,
    /// The roster's classmate names as one pattern, built on first use and
    /// dropped when `learn` meets a new name.
    pattern: Option<Regex>,
}

impl Names {
    pub(super) fn new(me: Option<i64>) -> Self {
        Names {
            people: HashMap::new(),
            me,
            students: Vec::new(),
            pattern: None,
        }
    }

    /// Learn a user from a roster entry or an embedded `user`.
    pub(super) fn learn(&mut self, user: &Value) {
        let Some(id) = user["id"].as_i64() else {
            return;
        };
        let person = self.people.entry(id).or_insert(Person {
            name: None,
            staff: false,
        });
        let before = (person.name.clone(), person.staff);
        if let Some(name) = user["name"].as_str() {
            person.name = Some(name.to_string());
        }
        person.staff |= is_staff(user);
        if before != (person.name.clone(), person.staff) {
            self.pattern = None;
        }
    }

    /// How `item` (a thread, answer or comment) names its author.
    pub(super) fn author(&mut self, item: &Value) -> String {
        if item["is_anonymous"].as_bool().unwrap_or(false) {
            return "Anonymous".to_string();
        }
        if item["user"].is_object() {
            self.learn(&item["user"]);
        }
        let Some(id) = item["user"]["id"].as_i64().or(item["user_id"].as_i64()) else {
            return "Anonymous".to_string();
        };
        if self.me == Some(id) {
            return "You".to_string();
        }
        if let Some(Person { name, staff: true }) = self.people.get(&id) {
            // Staff are never numbered as a student, named or not.
            return match name {
                Some(name) => format!("{name} (staff)"),
                None => "Staff".to_string(),
            };
        }
        format!("Student {}", self.number(id))
    }

    /// A classmate's number, handed out on first sight.
    fn number(&mut self, id: i64) -> usize {
        match self.students.iter().position(|&s| s == id) {
            Some(i) => i + 1,
            None => {
                self.students.push(id);
                self.students.len()
            }
        }
    }

    /// `text` with every classmate the roster names replaced by their label,
    /// so a post that quotes or greets one does not carry the name. Staff and
    /// the student keep theirs, and a roster name must stand alone as words:
    /// "Ada Lovelace" matches "thanks, ada  lovelace!" and not "Ada Lovelaces".
    pub(super) fn scrub(&mut self, text: &str) -> String {
        if self.pattern.is_none() {
            self.pattern = self.classmate_pattern();
        }
        let Some(pattern) = self.pattern.clone() else {
            return text.to_string();
        };
        let mut out = String::with_capacity(text.len());
        let mut from = 0;
        for m in pattern.find_iter(text) {
            let before = text[..m.start()].chars().next_back();
            let after = text[m.end()..].chars().next();
            let alone = !before.is_some_and(char::is_alphanumeric)
                && !after.is_some_and(char::is_alphanumeric);
            let Some(id) = alone.then(|| self.id_named(m.as_str())).flatten() else {
                continue;
            };
            out.push_str(&text[from..m.start()]);
            out.push_str(&format!("Student {}", self.number(id)));
            from = m.end();
        }
        out.push_str(&text[from..]);
        out
    }

    /// Whom the roster means by `name`, as it was written in a post.
    fn id_named(&self, name: &str) -> Option<i64> {
        let key = fold(name);
        self.classmates()
            .find(|(_, n)| fold(n) == key)
            .map(|(id, _)| id)
    }

    /// The roster's named people who are neither staff nor the student, by id.
    fn classmates(&self) -> impl Iterator<Item = (i64, &str)> {
        let mut found: Vec<_> = self
            .people
            .iter()
            .filter(|(id, p)| !p.staff && self.me != Some(**id))
            .filter_map(|(id, p)| Some((*id, p.name.as_deref()?.trim())))
            .filter(|(_, name)| !name.is_empty())
            .collect();
        found.sort();
        found.into_iter()
    }

    /// Every classmate name, longest first so "Ada Lovelace-Smith" wins over
    /// "Ada Lovelace", words separated by any whitespace.
    fn classmate_pattern(&self) -> Option<Regex> {
        let mut names: Vec<String> = self
            .classmates()
            .map(|(_, name)| {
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

fn is_staff(user: &Value) -> bool {
    ["course_role", "role"].iter().any(|key| {
        user[*key]
            .as_str()
            .is_some_and(|role| STAFF_ROLES.contains(&role.trim().to_ascii_lowercase().as_str()))
    })
}
