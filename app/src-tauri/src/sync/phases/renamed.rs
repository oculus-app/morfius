//! A synced file whose name a later sync builds differently: the thread or
//! announcement an earlier build named after a classmate in its title.

use crate::library::layout;
use crate::library::paths;
use crate::sync::{Engine, FileEvent, Subject};

impl Engine {
    /// The file this sync wrote at `old` (course-relative) is renamed to
    /// `new`, ahead of the write that replaces its bytes. Its row follows by
    /// id, so what hangs off it stays (`FileEvent::moved_from`), and its
    /// parse artifacts go. Nothing happens when `old` is `new`, when `old` is
    /// gone, or when `ours` does not know its text for one this sync made, so
    /// a file the student made is never touched. A `new` already on disk wins
    /// and `old` is deleted. A rename that fails deletes `old` too: its name
    /// or its text is what is being removed, and the write recreates it.
    pub(in crate::sync) fn rename_synced(
        &self,
        c: &Subject,
        old: &str,
        new: &str,
        ours: impl Fn(&str) -> bool,
    ) {
        if old == new {
            return;
        }
        let (Some(old_rel), Some(new_rel)) = (
            paths::course_rel_path(&c.code, old),
            paths::course_rel_path(&c.code, new),
        ) else {
            return;
        };
        let (from, to) = (self.data_dir.join(&old_rel), self.data_dir.join(&new_rel));
        let Some(text) = std::fs::read_to_string(&from).ok().filter(|t| ours(t)) else {
            return;
        };
        let moved = if to.exists() {
            std::fs::remove_file(&from)
        } else {
            to.parent()
                .map_or(Ok(()), std::fs::create_dir_all)
                .and_then(|()| std::fs::rename(&from, &to))
        };
        if let Err(e) = moved {
            elog!("[oculus] {old_rel}: could not rename it to {new_rel}: {e}");
            if let Err(e) = std::fs::remove_file(&from) {
                elog!("[oculus] {old_rel}: could not delete it: {e}");
                return;
            }
        }
        paths::purge_parse_artifacts(&self.data_dir, &old_rel);
        self.reporter.file(&FileEvent {
            subject_id: c.id,
            code: c.code.clone(),
            category: layout::category_of(new).to_string(),
            relative_path: new_rel,
            size_bytes: text.len() as u64,
            canvas_id: None,
            source_url: None,
            source_dates: Default::default(),
            action: "moved",
            moved_from: Some(old_rel),
        });
    }
}
