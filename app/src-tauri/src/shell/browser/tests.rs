use super::seed::{on_university_hosts, seeded_http_only, sent_to, set_cookie_header};
#[cfg(any(target_os = "macos", target_os = "windows"))]
use super::seed::{sessions_from, sso_changed};
#[cfg(any(target_os = "macos", target_os = "windows"))]
use std::sync::Mutex;

const CANVAS_HOST: &str = "canvas.lms.unimelb.edu.au";
const SSO_HOST: &str = "sso.unimelb.edu.au";

#[test]
fn sign_out_clears_what_cookies_for_url_would_send() {
    let (canvas, sso) = (CANVAS_HOST, SSO_HOST);
    assert!(sent_to("canvas.lms.unimelb.edu.au", canvas));
    assert!(sent_to(".unimelb.edu.au", canvas));
    assert!(sent_to(".sso.unimelb.edu.au", sso));
    assert!(!sent_to("library.unimelb.edu.au", canvas));
    assert!(!sent_to("lms.unimelb.edu.au.evil.com", canvas));
    assert!(!sent_to("edstem.org", sso));
}

#[test]
fn sessions_are_seeded_only_on_the_universitys_hosts() {
    let unimelb = |h| on_university_hosts(h, CANVAS_HOST, Some(SSO_HOST));
    assert!(unimelb("canvas.lms.unimelb.edu.au"));
    assert!(unimelb("library.unimelb.edu.au"));
    assert!(!unimelb("unimelb.edu.au.evil.com"));
    assert!(!unimelb("monash.edu.au"));

    // A hosted Canvas shares nothing with its IdP but the two hosts.
    let rmit = |h| on_university_hosts(h, "rmit.instructure.com", Some("myapps.rmit.edu.au"));
    assert!(rmit("rmit.instructure.com"));
    assert!(rmit("myapps.rmit.edu.au"));
    assert!(!rmit("other.instructure.com"));
    assert!(!rmit("www.rmit.edu.au"));

    let native = |h| on_university_hosts(h, "canvas.foo.edu", None);
    assert!(native("canvas.foo.edu"));
    assert!(!native("www.foo.edu"));
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
#[test]
fn okta_replaces_the_jar_only_when_the_stored_header_changed() {
    let mut seeded = None;
    assert!(
        !sso_changed(&mut seeded, None),
        "nothing stored, nothing to replace"
    );
    assert!(
        sso_changed(&mut seeded, Some("sid=a")),
        "the first seed of a run"
    );
    assert!(!sso_changed(&mut seeded, Some("sid=a")), "the same header");
    assert!(
        sso_changed(&mut seeded, Some("sid=b")),
        "a headless sign-in wrote a new one"
    );
    assert!(sso_changed(&mut seeded, None), "the session was dropped");
    assert!(!sso_changed(&mut seeded, None));
}

#[cfg(any(target_os = "macos", target_os = "windows"))]
#[test]
fn sessions_come_from_keyd_and_a_missing_keyd_or_session_seeds_nothing() {
    use crate::providers::credentials::Credentialed;
    use crate::test_support::{FakeKeyd, Scratch};
    use serde_json::json;

    let dir = Scratch::new("seed-sessions");
    let held = std::sync::Arc::new(Mutex::new(
        json!({"canvas": "canvas_session=a", "sso": "sid=1"}),
    ));
    let served = held.clone();
    let keyd = FakeKeyd::start(&dir, move |_, _| (served.lock().unwrap().clone(), vec![]));
    let client = Credentialed::at(&dir);
    let seeded = Mutex::new(None);

    let sessions = sessions_from(&client, &seeded, CANVAS_HOST, Some(SSO_HOST));
    assert_eq!(
        sessions,
        vec![
            (
                CANVAS_HOST.to_string(),
                "canvas_session=a".to_string(),
                true
            ),
            (SSO_HOST.to_string(), "sid=1".to_string(), true),
        ]
    );
    let sessions = sessions_from(&client, &seeded, CANVAS_HOST, Some(SSO_HOST));
    assert!(sessions[0].2, "Canvas always replaces");
    assert!(!sessions[1].2, "Okta was seeded already");

    *held.lock().unwrap() = json!({"canvas": "canvas_session=a", "sso": null});
    let sessions = sessions_from(&client, &seeded, CANVAS_HOST, Some(SSO_HOST));
    assert_eq!(sessions.len(), 1, "no Okta session, none seeded");
    assert_eq!(keyd.ops(), ["session_get", "session_get", "session_get"]);

    let empty = Scratch::new("seed-sessions-absent");
    let none = Mutex::new(None);
    assert!(sessions_from(
        &Credentialed::at(&empty),
        &none,
        CANVAS_HOST,
        Some(SSO_HOST)
    )
    .is_empty());
    assert_eq!(
        *none.lock().unwrap(),
        None,
        "a keyd that cannot be asked changes nothing"
    );
}

#[test]
fn a_seeded_session_cookie_is_secure_and_http_only_and_csrf_stays_readable() {
    assert!(seeded_http_only("canvas_session", None));
    assert!(seeded_http_only("sid", None));
    assert!(!seeded_http_only("_csrf_token", None));
    // The jar's own copy decides, either way.
    assert!(seeded_http_only("_csrf_token", Some(true)));
    assert!(!seeded_http_only("canvas_session", Some(false)));
    assert_eq!(
        set_cookie_header("canvas_session", "abc%2Bdef==", true),
        Some("canvas_session=abc%2Bdef==; Path=/; Secure; HttpOnly".into())
    );
    assert_eq!(
        set_cookie_header("_csrf_token", "t%2B", false),
        Some("_csrf_token=t%2B; Path=/; Secure".into())
    );
    // An empty value is still a cookie.
    assert!(set_cookie_header("log_session_id", "", false).is_some());
}

#[test]
fn a_cookie_that_could_break_its_header_is_never_seeded() {
    for (name, value) in [
        ("canvas_session", "a\r\nSet-Cookie: evil=1"),
        ("canvas_session", "a\nb"),
        ("canvas_session", "a; Domain=evil.example"),
        ("canvas_session", "a, evil=1"),
        ("canvas_session", "a\0b"),
        ("canvas_session", "a\u{7f}"),
        ("", "orphan"),
        ("na me", "x"),
        ("a=b", "x"),
        ("na;me", "x"),
        ("na\rme", "x"),
    ] {
        assert_eq!(
            set_cookie_header(name, value, true),
            None,
            "{name:?}={value:?}"
        );
    }
}

fn jarred(domain: &str, name: &str, value: &str) -> super::seed::Jarred {
    super::seed::Jarred {
        domain: domain.into(),
        name: name.into(),
        value: value.into(),
    }
}

fn wanted(name: &str, value: &str, replace: bool) -> super::seed::Wanted {
    super::seed::Wanted {
        host: CANVAS_HOST.into(),
        name: name.into(),
        value: value.into(),
        replace,
    }
}

/// C-04: a sibling host plants `canvas_session` on the university's parent
/// domain. Seeding must neither delete the student's own host copy nor leave
/// the planted cookie the only one the tab sends.
#[test]
fn a_parent_cookie_of_another_value_never_costs_the_student_their_host_copy() {
    use super::seed::{plan, Plan};

    let planted = [
        jarred(CANVAS_HOST, "canvas_session", "STUDENT"),
        jarred("unimelb.edu.au", "canvas_session", "ATTACKER"),
    ];
    let stored = [wanted("canvas_session", "STUDENT", true)];
    assert_eq!(
        plan(&planted, &stored),
        Plan::default(),
        "the host copy stays, and nothing is set over the parent"
    );

    // The stored session is the one the parent holds (Canvas rotated onto
    // it): the host copy would only shadow it, as before.
    let rotated = [
        jarred(CANVAS_HOST, "canvas_session", "OLD"),
        jarred("unimelb.edu.au", "canvas_session", "NEW"),
    ];
    let stored = [wanted("canvas_session", "NEW", true)];
    assert_eq!(
        plan(&rotated, &stored),
        Plan {
            stale: vec![0],
            fresh: vec![]
        }
    );
}

#[test]
fn a_replacing_cookie_with_no_parent_copy_is_deleted_and_set() {
    use super::seed::{plan, Plan};

    let jar = [
        jarred(CANVAS_HOST, "canvas_session", "OLD"),
        jarred(CANVAS_HOST, "_csrf_token", "keep"),
        jarred("unimelb.edu.au", "_ga", "x"),
    ];
    let stored = [
        wanted("canvas_session", "NEW", true),
        wanted("_csrf_token", "NEW", false),
        wanted("log_session_id", "NEW", false),
    ];
    assert_eq!(
        plan(&jar, &stored),
        Plan {
            stale: vec![0],
            fresh: vec![0, 2]
        },
        "a name that does not replace is only set where the jar has none"
    );
}
