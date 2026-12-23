//! `site_set` and `sign_out` one at a time.

use std::sync::Mutex;

#[derive(Default)]
pub(super) struct Flight(Mutex<()>);

impl Flight {
    /// Runs `work` with no other `exclusively` running.
    pub(super) fn exclusively<T>(&self, work: impl FnOnce() -> T) -> T {
        let _one = self.0.lock().unwrap_or_else(|p| p.into_inner());
        work()
    }
}
