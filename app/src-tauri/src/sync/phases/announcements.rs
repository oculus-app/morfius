//! Phase: announcements. A file never names a classmate: the course's
//! teaching staff (Canvas's teacher, TA and designer enrolments) keep their
//! names, any other author reads `Student N`, and the title and message have
//! the course's students replaced the same way (`sources/classmates`).

use std::collections::HashSet;

use serde_json::Value;

use crate::library::layout::{self, SyncedKind};
use crate::pages::md;
use crate::sources::classmates::{scrub_fragment, Roster};
use crate::sync::phases::{Doc, Part};
use crate::sync::render::slug;
use crate::sync::SourceDates;
use crate::sync::{CourseCtx, Engine, Progress, Subject};

impl Engine {
    pub(in crate::sync) fn scrape_announcements(
        &self,
        c: &Subject,
        ctx: &mut CourseCtx,
    ) -> Result<(), String> {
        let list = self.canvas.get_all(&format!(
            "{}/api/v1/courses/{}/discussion_topics?only_announcements=true&per_page=100&include[]=author",
            self.canvas.base()?,
            c.id
        ))?;

        // Asked for once, when the first announcement with a message needs it.
        let mut roster: Option<Roster> = None;
        for (i, a) in list.iter().enumerate() {
            if self.reporter.cancelled() {
                break;
            }
            let title = a["title"].as_str().unwrap_or("Announcement");
            self.reporter.progress(&Progress {
                done: i + 1,
                total: list.len(),
                course: c.code.clone(),
                phase: "announcements".into(),
                label: title.to_string(),
            });

            let Some(message) = a["message"].as_str().filter(|s| !s.is_empty()) else {
                continue;
            };
            ctx.crawl.absorb(md::canvas_links(message, c.id));
            let date = a["posted_at"]
                .as_str()
                .or_else(|| a["created_at"].as_str())
                .unwrap_or("")
                .chars()
                .take(10)
                .collect::<String>();
            let roster = roster.get_or_insert_with(|| self.course_roster(c));
            let shown = shown(roster, a);

            let mut header = format!("# {}\n\n", shown.title);
            if !date.is_empty() {
                header.push_str(&format!("**Date:** {date}  \n"));
            }
            if let Some(author) = &shown.author {
                header.push_str(&format!("**From:** {author}\n"));
            }
            header.push_str("\n---\n\n");

            let file_of = |title: &str| match date.as_str() {
                "" => format!("{}.md", slug(title)),
                date => format!("{date}-{}.md", slug(title)),
            };
            let name = layout::synced(SyncedKind::Announcements, &file_of(&shown.title));
            // An earlier build named the file after the title as Canvas has it.
            let before = layout::synced(SyncedKind::Announcements, &file_of(title));
            let first_line = format!("# {title}\n");
            self.rename_synced(c, &before, &name, |text| text.starts_with(&first_line));
            let body = self.convert(&shown.message, c, &name, ctx);
            let doc = Doc {
                dates: SourceDates::announcement(a),
                ..Doc::new(&name, vec![Part::Text(header), Part::Body(body)])
            };
            self.queue_doc(c, ctx, doc);
        }
        Ok(())
    }
}

/// What an announcement is written as.
pub(super) struct Shown {
    pub title: String,
    /// The `**From:**` name, `None` for an announcement without an author.
    pub author: Option<String>,
    /// The message's HTML.
    pub message: String,
}

/// `a` (a discussion topic with its `author`) with its classmates replaced.
/// Numbers start again in each announcement, so a newer one does not renumber
/// the rest. The author is labelled first, so a student who posts and is also
/// named in the text keeps one number.
pub(super) fn shown(roster: &mut Roster, a: &Value) -> Shown {
    roster.restart_numbers();
    let author = author_label(roster, &a["author"]);
    Shown {
        title: roster.scrub(a["title"].as_str().unwrap_or("Announcement")),
        author,
        message: scrub_fragment(roster, a["message"].as_str().unwrap_or("")),
    }
}

/// `name` for a staff member, or when the course's staff could not be listed
/// (nothing says who is a classmate then); `Student N` for anyone else,
/// numbered by first sight. An author without an id is never known to be
/// staff, and is one author for every such post.
fn author_label(roster: &mut Roster, author: &Value) -> Option<String> {
    let name = author["display_name"].as_str().filter(|n| !n.is_empty())?;
    let id = author["id"].as_i64();
    if !roster.kept_is_complete() || id.is_some_and(|id| roster.keeps(id)) {
        return Some(name.to_string());
    }
    if let Some(id) = id {
        roster.add(id, name);
    }
    Some(roster.label(id.unwrap_or(0)))
}

impl Engine {
    /// Who the course's announcements may name: its staff and the student
    /// keep their names, its students (as Canvas's People tab lists them) are
    /// replaced. A list Canvas will not give is logged once and skipped.
    fn course_roster(&self, c: &Subject) -> Roster {
        let staff = self.course_staff(c);
        let mut roster = Roster::new(staff.is_some());
        for id in staff.into_iter().flatten() {
            roster.keep(id);
        }
        if let Some(me) = self.canvas_user_id() {
            roster.keep(me);
        }
        for user in self.course_students(c) {
            let Some(id) = user["id"].as_i64() else {
                continue;
            };
            for key in ["name", "sortable_name"] {
                if let Some(name) = user[key].as_str() {
                    roster.add(id, name);
                }
            }
        }
        roster
    }

    /// The signed-in student's Canvas user id.
    fn canvas_user_id(&self) -> Option<i64> {
        let url = format!("{}/api/v1/users/self", self.canvas.base().ok()?);
        let (users, _) = self.canvas.get_all_checked(&url).ok()?;
        users.first()?["id"].as_i64()
    }

    /// The course's students, as many as Canvas lists.
    fn course_students(&self, c: &Subject) -> Vec<Value> {
        let Ok(base) = self.canvas.base() else {
            return Vec::new();
        };
        let url = format!(
            "{base}/api/v1/courses/{}/users?enrollment_type[]=student&per_page=100",
            c.id
        );
        match self.canvas.get_all_checked(&url) {
            Ok((users, true)) if !users.is_empty() => users,
            Ok((users, _)) => {
                self.reporter.log(
                    "info",
                    &c.code,
                    "announcements: the course's students are not all listed, so a classmate's name may stay in an announcement",
                );
                users
            }
            Err(e) => {
                elog!("[oculus] {}: students not listed: {e}", c.code);
                Vec::new()
            }
        }
    }

    /// The ids of the course's teachers, TAs and designers, or `None` when
    /// Canvas would not list them (a hidden People tab, or an empty answer).
    fn course_staff(&self, c: &Subject) -> Option<HashSet<i64>> {
        let url = format!(
            "{}/api/v1/courses/{}/users?enrollment_type[]=teacher&enrollment_type[]=ta&enrollment_type[]=designer&per_page=100",
            self.canvas.base().ok()?,
            c.id
        );
        match self.canvas.get_all_checked(&url) {
            Ok((users, true)) if !users.is_empty() => {
                Some(users.iter().filter_map(|u| u["id"].as_i64()).collect())
            }
            _ => {
                self.reporter.log(
                    "info",
                    &c.code,
                    "announcements: the course's staff are not listed, so authors keep their names",
                );
                None
            }
        }
    }
}
