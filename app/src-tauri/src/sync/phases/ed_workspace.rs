//! A challenge slide's workspace folder, `<NN>-<slide-slug>/` beside the slide
//! file: a read-only mirror of the student's workspace on Ed, fetched only by
//! the slide's Resync, never by a sync, since connecting to a workspace starts
//! a container on Ed. Ed's files are written at Ed's own paths and everything
//! else in the folder is deleted, but only once a download has come in and
//! unpacked.

use std::io::{Read, Seek};
use std::path::PathBuf;
use std::sync::atomic::Ordering;

use crate::library::layout::{self, SyncedKind};
use crate::library::paths;
use crate::sources::ed;
use crate::sources::ed::workspace::{self, Keep, Pruned, MAX_WORKSPACE_BYTES};
use crate::sources::ed::Workspace;
use crate::sync::{Engine, FileEvent, Subject};

/// Data-dir folder of per-challenge records, `<challenge_id>.json`, each
/// marking a workspace whose folder may hold local edits. A challenge's
/// Resync replaces them, says how many in one log line, then deletes its
/// record.
pub(in crate::sync) const EDIT_RECORDS: &str = "ed-workspaces";

/// A workspace zip streamed to the library volume's scratch folder rather
/// than held in memory; the file goes with this value.
pub(in crate::sync) struct ScratchZip {
    file: std::fs::File,
    path: PathBuf,
}

impl Read for ScratchZip {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        self.file.read(buf)
    }
}

impl Seek for ScratchZip {
    fn seek(&mut self, to: std::io::SeekFrom) -> std::io::Result<u64> {
        self.file.seek(to)
    }
}

impl Drop for ScratchZip {
    fn drop(&mut self) {
        if let Err(e) = std::fs::remove_file(&self.path) {
            elog!("[oculus] {}: could not delete: {e}", self.path.display());
        }
    }
}

/// What one mirror did to a challenge's folder: Ed's files written new,
/// rewritten or left as they were, and the files Ed lacks deleted.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct Mirrored {
    pub added: usize,
    pub updated: usize,
    pub unchanged: usize,
    pub removed: usize,
}

impl Engine {
    /// One challenge's workspace resynced outside a sync (the slide's
    /// Resync); `slide_md` is the slide file's data-dir-relative path. The
    /// Ed course is resolved first, as the sync's Ed phase does, which
    /// renews the token or mints a new one through Canvas.
    pub fn resync_workspace(
        &self,
        c: &Subject,
        challenge_id: i64,
        slide_title: &str,
        slide_md: &str,
    ) -> Result<Mirrored, String> {
        let stem = slide_stem_of(&c.code, slide_md)?;
        match self.ed.resolve_course(&self.canvas, c.id, &c.code)? {
            Some(_) => self.fetch_workspace(c, challenge_id, slide_title, &stem),
            None => Err("This subject has no Ed course on Canvas.".into()),
        }
    }

    /// The student's current workspace for a challenge, mirrored into the
    /// slide's folder. Fetched each time: Ed gives no version for a
    /// workspace, and the byte compare keeps unchanged files unchanged.
    fn fetch_workspace(
        &self,
        c: &Subject,
        challenge_id: i64,
        slide_title: &str,
        slide_stem: &str,
    ) -> Result<Mirrored, String> {
        let zip = self
            .ed
            .workspace_zip(challenge_id, ed::open_live_workspace, |url| {
                self.download_workspace(url, challenge_id)
            });
        let record = self
            .data_dir
            .join(EDIT_RECORDS)
            .join(format!("{challenge_id}.json"));
        let had_edits = record.is_file();
        let mirrored = self.mirror_workspace(c, slide_title, slide_stem, zip, had_edits)?;
        if had_edits {
            self.forget_edit_record(&record);
        }
        Ok(mirrored)
    }

    /// The workspace zip streamed to a scratch file, so a runaway download
    /// stops at [`MAX_WORKSPACE_BYTES`] instead of filling memory. The ticket
    /// is a credential: the errors name neither it nor the URL (the host,
    /// at most).
    fn download_workspace(&self, url: &str, challenge_id: i64) -> Result<ScratchZip, String> {
        let dir = paths::scratch_dir(&self.data_dir);
        std::fs::create_dir_all(&dir).map_err(|e| format!("no scratch folder: {e}"))?;
        let path = dir.join(format!(
            "ed-workspace-{challenge_id}-{}.zip",
            std::process::id()
        ));
        let got = self
            .canvas
            .download_capped(url, &path, MAX_WORKSPACE_BYTES, &|_| {}, &|| self.stopped());
        // Owns the file from here, so every exit below deletes it.
        let opened = got.and_then(|_| std::fs::File::open(&path).map_err(|e| e.to_string()));
        match opened {
            Ok(file) => Ok(ScratchZip { file, path }),
            Err(e) => {
                let _ = std::fs::remove_file(&path);
                Err(e)
            }
        }
    }

    /// Make the slide's folder hold exactly the files of Ed's `zip`: the
    /// rest deleted, then each of Ed's written, one at a time. A failed
    /// download, a zip that will not unpack and one over its limits
    /// (`workspace::MAX_WORKSPACE_BYTES`, `MAX_ENTRIES`) leave the folder as
    /// it is: a `warning`, and the error. `had_edits` counts what this
    /// replaced towards the Resync's line about local edits.
    pub(super) fn mirror_workspace<R: Read + Seek>(
        &self,
        c: &Subject,
        slide_title: &str,
        slide_stem: &str,
        zip: Result<R, String>,
        had_edits: bool,
    ) -> Result<Mirrored, String> {
        let say = |level: &str, line: &str| {
            self.reporter.log(
                level,
                &c.code,
                &format!("ed workspace {slide_title}: {line}"),
            )
        };
        let failed = |e: String| {
            say("warning", &e);
            Err(e)
        };
        let mut workspace = match zip.and_then(Workspace::open) {
            Ok(workspace) => workspace,
            Err(e) => return failed(e),
        };
        let skipped = std::mem::take(&mut workspace.skipped);
        let files = std::mem::take(&mut workspace.files);
        let Some(dir) = paths::course_rel_path(&c.code, slide_stem) else {
            return failed(format!("invalid path: {slide_stem}"));
        };
        for line in &skipped {
            say("info", &line.to_string());
        }
        if files.is_empty() && skipped.is_empty() {
            say("info", "Ed's workspace is empty, so its folder is too");
        }

        // A file left out of the zip's unpack is still Ed's, so it stays.
        let ed_paths = files
            .iter()
            .map(|f| f.path.as_str())
            .chain(skipped.iter().map(|s| s.path.as_str()));
        let pruned = self.prune_workspace(&dir, ed_paths);
        for (path, e) in &pruned.failed {
            say("warning", &format!("{path}: could not delete it: {e}"));
        }
        for path in &pruned.removed {
            say("info", &format!("{path} deleted: Ed's workspace has none"));
            let rel = format!("{dir}/{path}");
            self.reporter.file(&FileEvent {
                subject_id: c.id,
                code: c.code.clone(),
                category: layout::category_of(&rel).to_string(),
                relative_path: rel,
                size_bytes: 0,
                canvas_id: None,
                source_url: None,
                source_dates: Default::default(),
                action: "removed",
                moved_from: None,
            });
        }
        let mut replaced = pruned.removed.iter().filter(|p| is_edit(p)).count();
        let mut mirrored = Mirrored {
            removed: pruned.removed.len(),
            ..Mirrored::default()
        };

        for f in &files {
            let stored = workspace
                .read(f)
                .and_then(|bytes| self.store_workspace_file(c, &dir, &f.path, &bytes));
            match stored {
                Ok(paths::WriteAction::New) => mirrored.added += 1,
                Ok(paths::WriteAction::Updated) => {
                    mirrored.updated += 1;
                    replaced += 1;
                }
                Ok(paths::WriteAction::Unchanged) => mirrored.unchanged += 1,
                Err(e) => say("warning", &format!("{}: {e}", f.path)),
            }
        }
        if had_edits {
            self.replaced_edits.fetch_add(replaced, Ordering::Relaxed);
        }
        Ok(mirrored)
    }

    /// `workspace::prune` over the slide's folder `dir` (data-dir-relative),
    /// keeping Ed's files and the parse artifacts each carries. A deleted
    /// file's artifacts go with it, those outside the folder too.
    fn prune_workspace<'a>(&self, dir: &str, ed_paths: impl Iterator<Item = &'a str>) -> Pruned {
        let mut keep = Keep::default();
        for path in ed_paths {
            let rel = format!("{dir}/{path}");
            keep.prefixes
                .extend(paths::parse_artifacts(&self.data_dir, &rel));
            keep.files.insert(self.data_dir.join(rel));
        }
        let pruned = workspace::prune(&self.data_dir.join(dir), &keep);
        for path in &pruned.removed {
            for artifact in paths::parse_artifacts(&self.data_dir, &format!("{dir}/{path}")) {
                if !keep.holds(&artifact) {
                    let _ = if artifact.is_dir() {
                        std::fs::remove_dir_all(&artifact)
                    } else {
                        std::fs::remove_file(&artifact)
                    };
                }
            }
        }
        pruned
    }

    /// Store one workspace file at Ed's own path under the slide's folder
    /// `dir`, through the workspace guard (`workspace::resolve`). Returns
    /// what the write did.
    fn store_workspace_file(
        &self,
        c: &Subject,
        dir: &str,
        path: &str,
        bytes: &[u8],
    ) -> Result<paths::WriteAction, String> {
        let action = {
            let _s = crate::sync::trace::span("write", &c.code, path);
            let root = self.data_dir.join(dir);
            std::fs::create_dir_all(&root).map_err(|e| e.to_string())?;
            let target = workspace::resolve(&root, path)?;
            let action = match std::fs::read(&target) {
                Ok(existing) if existing == bytes => paths::WriteAction::Unchanged,
                Ok(_) => paths::WriteAction::Updated,
                Err(_) => paths::WriteAction::New,
            };
            if action != paths::WriteAction::Unchanged {
                if let Some(parent) = target.parent() {
                    std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                }
                std::fs::write(&target, bytes).map_err(|e| e.to_string())?;
            }
            action
        };
        let rel = format!("{dir}/{path}");
        if action == paths::WriteAction::Updated {
            paths::purge_parse_artifacts(&self.data_dir, &rel);
        }
        self.reporter.file(&FileEvent {
            subject_id: c.id,
            code: c.code.clone(),
            relative_path: rel.clone(),
            size_bytes: bytes.len() as u64,
            category: layout::category_of(&rel).to_string(),
            canvas_id: None,
            source_url: None,
            source_dates: Default::default(),
            action: action.as_str(),
            moved_from: None,
        });
        if self.parse_pdfs && paths::is_pdf(&rel) {
            self.trigger_parse(&rel, c.id);
        }
        Ok(action)
    }

    /// Once a Resync has mirrored a challenge with an edit record, say how
    /// many local edits it replaced and delete `record`, then the records
    /// folder once it is empty.
    pub(in crate::sync) fn forget_edit_record(&self, record: &std::path::Path) {
        let n = self.replaced_edits.swap(0, Ordering::Relaxed);
        if n > 0 {
            let edits = if n == 1 { "edit was" } else { "edits were" };
            self.reporter.log(
                "info",
                "",
                &format!("{n} local {edits} replaced by Ed's copy: challenge files now mirror Ed"),
            );
        }
        if let Err(e) = std::fs::remove_file(record) {
            elog!("[oculus] {}: could not delete: {e}", record.display());
        }
        if let Some(records) = record.parent() {
            // Fails, as it should, while another challenge's record is left.
            let _ = std::fs::remove_dir(records);
        }
    }
}

/// The stem a slide's challenge is mirrored under (subject-relative, as
/// `ed_lessons::slide_stem` builds it) from the slide file's data-dir-relative
/// path. The mirror deletes what Ed lacks, so only a sanitised slide file two
/// levels inside the subject's lessons folder is taken.
pub(in crate::sync) fn slide_stem_of(code: &str, slide_md: &str) -> Result<String, String> {
    let lessons = format!("{}/", layout::synced_dir(SyncedKind::Lessons));
    slide_md
        .strip_prefix(&layout::in_course(code, ""))
        .and_then(ed::slide_workspace_dir)
        .filter(|stem| paths::safe_rel_path(stem).as_deref() == Some(*stem))
        .filter(|stem| {
            stem.strip_prefix(&lessons)
                .is_some_and(|slide| slide.split('/').count() == 2)
        })
        .map(str::to_string)
        .ok_or_else(|| format!("{slide_md} is not a lesson slide of {code}"))
}

/// Whether a deleted workspace file could have been the student's edit: not
/// a hidden file and not a conflict copy (`<stem>.ed-server.<ext>`).
fn is_edit(path: &str) -> bool {
    !path.split('/').any(|p| p.starts_with('.')) && !path.contains(".ed-server")
}
