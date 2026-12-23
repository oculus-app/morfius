use std::cell::Cell;

use serde_json::json;

use super::*;
use crate::test_support::{FakeKeyd, Scratch};

/// Canvas as a test sees it: the held session's user, and each header's.
struct Canvases {
    held: Held,
    users: Vec<(&'static str, Result<i64, String>)>,
    asked: Cell<u32>,
}

impl Canvases {
    fn new(held: Held, users: Vec<(&'static str, Result<i64, String>)>) -> Self {
        Canvases {
            held,
            users,
            asked: Cell::new(0),
        }
    }
}

impl Who for Canvases {
    fn held(&self) -> Held {
        self.asked.set(self.asked.get() + 1);
        self.held
    }
    fn of(&self, header: &str) -> Result<i64, String> {
        self.asked.set(self.asked.get() + 1);
        self.users
            .iter()
            .find(|(h, _)| *h == header)
            .map(|(_, user)| user.clone())
            .unwrap_or_else(|| Err("no such session".into()))
    }
}

const HELD: &str = "canvas_session=STUDENT";
const PLANTED: &str = "canvas_session=ATTACKER";

/// A keyd holding `canvas` (and nothing else).
fn keyd(name: &str, canvas: Option<&'static str>) -> (Scratch, FakeKeyd, Credentialed) {
    let dir = Scratch::new(name);
    let fake = FakeKeyd::start(&dir, move |header, _| match header["op"].as_str() {
        Some("session_get") => (json!({"canvas": canvas, "sso": null}), vec![]),
        _ => (json!({"stored": true}), vec![]),
    });
    let client = Credentialed::at(&dir);
    (dir, fake, client)
}

fn puts(keyd: &FakeKeyd) -> Vec<String> {
    keyd.requests()
        .into_iter()
        .filter(|(h, _)| h["op"] == "session_put")
        .map(|(h, _)| {
            format!(
                "{}:{}",
                h["kind"].as_str().unwrap(),
                h["value"].as_str().unwrap()
            )
        })
        .collect()
}

fn snapshot(canvas: &str) -> Vec<(Kind, String)> {
    vec![
        (Kind::Canvas, canvas.to_string()),
        (Kind::Sso, "idx=OKTA".to_string()),
    ]
}

/// C-04: a parent-domain `canvas_session` another user's account signs in
/// replaces nothing, and nothing else in that snapshot is stored either.
#[test]
fn a_planted_parent_session_of_another_user_is_not_stored() {
    let (_dir, fake, client) = keyd("identity-planted", Some(HELD));
    let canvas = Canvases::new(Held::User(1), vec![(HELD, Ok(1)), (PLANTED, Ok(2))]);
    assert!(!store_checked(&client, &snapshot(PLANTED), true, &canvas));
    assert_eq!(puts(&fake), Vec::<String>::new());
}

/// The same session Canvas rotated onto the parent domain is the student's.
#[test]
fn a_rotated_parent_session_of_the_same_user_is_stored() {
    let (_dir, fake, client) = keyd("identity-rotated", Some(HELD));
    let canvas = Canvases::new(
        Held::User(1),
        vec![(HELD, Ok(1)), ("canvas_session=ROTATED", Ok(1))],
    );
    assert!(store_checked(
        &client,
        &snapshot("canvas_session=ROTATED"),
        true,
        &canvas
    ));
    assert_eq!(
        puts(&fake),
        ["canvas:canvas_session=ROTATED", "sso:idx=OKTA"]
    );
}

#[test]
fn a_session_that_cannot_be_vouched_for_replaces_nothing_held() {
    for (name, held, candidate) in [
        ("held unknown", Held::Unknown, Ok(1)),
        (
            "candidate refused",
            Held::User(1),
            Err("Canvas answered HTTP 401".to_string()),
        ),
        (
            "dead held, candidate refused",
            Held::Dead,
            Err("Canvas answered HTTP 401".to_string()),
        ),
    ] {
        let (_dir, fake, client) = keyd("identity-unvouched", Some(HELD));
        let canvas = Canvases::new(held, vec![(PLANTED, candidate)]);
        assert!(
            !store_checked(&client, &snapshot(PLANTED), true, &canvas),
            "{name}"
        );
        assert!(puts(&fake).is_empty(), "{name}");
    }
}

/// A held session Canvas already turned down is no one's: a session Canvas
/// accepts replaces it, as signing in again does.
#[test]
fn a_dead_held_session_is_replaced_by_one_canvas_accepts() {
    let (_dir, fake, client) = keyd("identity-dead", Some(HELD));
    let canvas = Canvases::new(Held::Dead, vec![(PLANTED, Ok(2))]);
    assert!(store_checked(&client, &snapshot(PLANTED), true, &canvas));
    assert_eq!(puts(&fake).len(), 2);
}

/// Only a session with a cookie from a parent domain is asked about, and only
/// when it would replace another: a host's own cookie cannot be planted by a
/// sibling, a first sign-in replaces nothing, and an unchanged session is
/// the one held.
#[test]
fn nothing_is_asked_where_nothing_could_have_been_planted_or_replaced() {
    let nobody = Canvases::new(Held::Unknown, vec![]);

    let (_dir, fake, client) = keyd("identity-host-only", Some(HELD));
    assert!(store_checked(&client, &snapshot(PLANTED), false, &nobody));
    assert_eq!(puts(&fake).len(), 2);
    assert!(fake.ops().iter().all(|op| op != "session_get"));

    let (_dir, fake, client) = keyd("identity-first", None);
    assert!(store_checked(&client, &snapshot(PLANTED), true, &nobody));
    assert_eq!(puts(&fake).len(), 2);

    let (_dir, fake, client) = keyd("identity-unchanged", Some(HELD));
    assert!(store_checked(&client, &snapshot(HELD), true, &nobody));
    assert_eq!(puts(&fake).len(), 2);

    assert_eq!(nobody.asked.get(), 0, "Canvas was never asked");
}

#[test]
fn a_held_session_keyd_cannot_give_is_not_replaced() {
    let dir = Scratch::new("identity-keyd-down");
    let client = Credentialed::at(&dir);
    let nobody = Canvases::new(Held::User(1), vec![(PLANTED, Ok(1))]);
    assert!(!store_checked(&client, &snapshot(PLANTED), true, &nobody));
}

#[test]
fn users_are_read_from_canvas_answers_with_or_without_the_json_guard() {
    assert_eq!(user_id(r#"{"id": 42, "name": "A"}"#), Some(42));
    assert_eq!(user_id(r#"while(1);{"id":42}"#), Some(42));
    assert_eq!(user_id(r#"{"id":"42"}"#), None);
    assert_eq!(user_id(r#"{"name":"anonymous"}"#), None);
    assert_eq!(user_id("<html>"), None);
}

/// The candidate cookie goes nowhere in clear.
#[test]
fn a_cookie_is_never_sent_to_a_canvas_that_is_not_https() {
    assert!(user_at("http://canvas.example", "canvas_session=a")
        .unwrap_err()
        .contains("https"));
}
