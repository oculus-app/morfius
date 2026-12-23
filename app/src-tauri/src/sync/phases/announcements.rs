//! Phase: announcements. Their **From:** line never names a classmate: the
//! course's teaching staff (Canvas's teacher, TA and designer enrolments) keep
//! their names, and any other author reads `Student N`.

use std::collections::HashSet;

use serde_json::Value;

use crate::library::layout::{self, SyncedKind};
use crate::pages::md;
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

        let mut roster = StaffRoster::new(self, c);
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
            let author = roster.author(&a["author"]);

            let mut header = format!("# {title}\n\n");
            if !date.is_empty() {
                header.push_str(&format!("**Date:** {date}  \n"));
            }
            if let Some(author) = author {
                header.push_str(&format!("**From:** {author}\n"));
            }
            header.push_str("\n---\n\n");

            let file = if date.is_empty() {
                format!("{}.md", slug(title))
            } else {
                format!("{date}-{}.md", slug(title))
            };
            let name = layout::synced(SyncedKind::Announcements, &file);
            let body = self.convert(message, c, &name, ctx);
            let doc = Doc {
                dates: SourceDates::announcement(a),
                ..Doc::new(&name, vec![Part::Text(header), Part::Body(body)])
            };
            self.queue_doc(c, ctx, doc);
        }
        Ok(())
    }
}

/// Who an announcement's author is shown as. The staff roster is asked for
/// once, when the first announcement with an author needs it.
struct StaffRoster<'a> {
    engine: &'a Engine,
    course: &'a Subject,
    staff: Option<Option<HashSet<i64>>>,
    /// Non-staff authors in the order first seen.
    students: Vec<i64>,
}

impl<'a> StaffRoster<'a> {
    fn new(engine: &'a Engine, course: &'a Subject) -> Self {
        StaffRoster {
            engine,
            course,
            staff: None,
            students: Vec::new(),
        }
    }

    fn author(&mut self, author: &Value) -> Option<String> {
        let name = author["display_name"].as_str().filter(|n| !n.is_empty())?;
        let id = author["id"].as_i64();
        let (engine, course) = (self.engine, self.course);
        let staff = self
            .staff
            .get_or_insert_with(|| engine.course_staff(course));
        Some(author_label(name, id, staff.as_ref(), &mut self.students))
    }
}

/// `name` for a staff member, or when no roster could be read (nothing says
/// who is a classmate then); `Student N` for anyone else, numbered by first
/// sight. An author without an id is never known to be staff.
pub(super) fn author_label(
    name: &str,
    id: Option<i64>,
    staff: Option<&HashSet<i64>>,
    students: &mut Vec<i64>,
) -> String {
    let Some(staff) = staff else {
        return name.to_string();
    };
    match id {
        Some(id) if staff.contains(&id) => name.to_string(),
        // An id Canvas did not give is one author for every such post.
        _ => {
            let id = id.unwrap_or(0);
            let n = match students.iter().position(|&s| s == id) {
                Some(i) => i + 1,
                None => {
                    students.push(id);
                    students.len()
                }
            };
            format!("Student {n}")
        }
    }
}

impl Engine {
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
