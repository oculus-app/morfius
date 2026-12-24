//! Whose Canvas session a browser hands over.
//!
//! A cookie on the university's parent domain (`shell::browser::scope`) can
//! be set by any sibling host under it, so a Canvas session read from there
//! may be one a stranger planted: keyd would then hold, and the app, the CLI
//! and the agents act as, their account. Before such a session replaces the
//! one keyd holds, Canvas is asked whose each is, and a different user's is
//! refused ([`store_checked`]).

use std::path::PathBuf;
use std::time::Duration;

use keyd_core::client::SessionKind as Kind;

use super::session;
use crate::providers::credentials::Credentialed;
use crate::sources::canvas::{Canvas, SessionProbe};

/// Whose session keyd holds.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Held {
    User(i64),
    /// Canvas no longer accepts it.
    Dead,
    /// Canvas could not be asked, or its answer named no user.
    Unknown,
}

/// How the two sessions' users are learned: Canvas, or a stand-in in tests.
pub(crate) trait Who {
    /// The user of the session keyd holds.
    fn held(&self) -> Held;
    /// The user a cookie header signs in, or why Canvas would not say.
    fn of(&self, header: &str) -> Result<i64, String>;
}

/// Asks the Canvas the profile names: the held session through keyd, a
/// candidate header directly (keyd attaches only what it holds).
pub(crate) struct Live {
    pub(crate) data_dir: PathBuf,
}

impl Who for Live {
    fn held(&self) -> Held {
        match Canvas::open(&self.data_dir).probe_user() {
            (SessionProbe::Valid(_), Some(id)) => Held::User(id),
            (SessionProbe::Rejected(_), _) => Held::Dead,
            _ => Held::Unknown,
        }
    }

    fn of(&self, header: &str) -> Result<i64, String> {
        let base = Canvas::open(&self.data_dir)
            .base()
            .map_err(|e| e.to_string())?;
        user_at(&base, header)
    }
}

/// `GET <base>/api/v1/users/self` with `header`, never followed off the host
/// and never over plain http: the id of the user it signs in.
fn user_at(base: &str, header: &str) -> Result<i64, String> {
    if !base.starts_with("https://") {
        return Err("Canvas is not at an https address".into());
    }
    let agent = crate::sources::http::agent()
        .redirects(0)
        .timeout(Duration::from_secs(20))
        .build();
    let body = agent
        .get(&format!("{base}/api/v1/users/self"))
        .set("Cookie", header)
        .set("Accept", "application/json")
        .call()
        .map_err(|e| match e {
            ureq::Error::Status(code, _) => format!("Canvas answered HTTP {code}"),
            other => other.to_string(),
        })?
        .into_string()
        .map_err(|e| e.to_string())?;
    user_id(&body).ok_or_else(|| "Canvas named no user".into())
}

/// The `id` of a `/users/self` answer, which Canvas may prefix with
/// `while(1);`.
fn user_id(body: &str) -> Option<i64> {
    let body = body.trim_start();
    let body = body.strip_prefix("while(1);").unwrap_or(body);
    serde_json::from_str::<serde_json::Value>(body)
        .ok()?
        .get("id")?
        .as_i64()
}

/// Whether a session for `candidate` may replace the held one, as Canvas
/// answers for each. An unreadable held session is no one's to protect, so a
/// candidate Canvas accepts replaces a dead one; nothing replaces one that
/// cannot be checked.
fn may_replace(held: Held, candidate: Result<i64, String>) -> Result<(), String> {
    match (held, candidate) {
        (Held::User(held), Ok(user)) if held == user => Ok(()),
        (Held::User(_), Ok(_)) => Err("it signs in a different Canvas user".into()),
        (Held::Dead, Ok(_)) => Ok(()),
        (Held::Unknown, _) => Err("the session now held could not be checked".into()),
        (_, Err(why)) => Err(format!("Canvas would not vouch for it: {why}")),
    }
}

/// `session::store_snapshot` for what a browser's jar holds. When a Canvas
/// cookie in it came from a parent domain (`from_parent`) and keyd holds a
/// different Canvas session, the snapshot is stored only if Canvas says both
/// are the same user; otherwise none of it is, and this is false.
pub(crate) fn store_checked(
    keyd: &Credentialed,
    snapshot: &[(Kind, String)],
    from_parent: bool,
    who: &dyn Who,
) -> bool {
    let canvas = snapshot
        .iter()
        .find(|(kind, header)| *kind == Kind::Canvas && !header.is_empty())
        .map(|(_, header)| header.as_str());
    if let Some(candidate) = canvas.filter(|_| from_parent) {
        if let Err(why) = check(keyd, candidate, who) {
            elog!("[oculus] not saving the browser's Canvas session: {why}");
            return false;
        }
    }
    session::store_snapshot(keyd, snapshot)
}

fn check(keyd: &Credentialed, candidate: &str, who: &dyn Who) -> Result<(), String> {
    let held = keyd
        .session_get()
        .map_err(|e| format!("the held session could not be read: {e}"))?
        .canvas
        .filter(|held| !held.trim().is_empty());
    match held {
        // Nothing to replace: this is a first sign-in.
        None => Ok(()),
        Some(held) if held == candidate => Ok(()),
        Some(_) => may_replace(who.held(), who.of(candidate)),
    }
}

#[cfg(test)]
mod tests;
