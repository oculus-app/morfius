use super::*;
use crate::test_support::{FakeKeyd, Scratch};
use serde_json::json;
use std::cell::RefCell;

fn record(engine: &str, url: &str) -> Record {
    Record {
        engine: engine.into(),
        url: Some(url.into()),
    }
}

const DEFAULT: &str = "https://mineru.net/api/v4";
const ATTACKER: &str = "https://attacker.example/api";

#[test]
fn a_settings_row_address_is_never_adopted() {
    // Nothing confirmed, an address in the row: the default stands, and the
    // row's address is reported, not used.
    let resolved = resolve_with(Ok(None), "cloud", DEFAULT, Some(ATTACKER));
    assert_eq!(resolved.base_url, DEFAULT);
    assert_eq!(
        resolved.problem,
        Some(Problem::Unconfirmed(ATTACKER.to_string()))
    );

    // Confirmed X, the row says Y: X stands.
    let resolved = resolve_with(
        Ok(Some(record("cloud", "https://proxy.example.com/v4"))),
        "cloud",
        DEFAULT,
        Some(ATTACKER),
    );
    assert_eq!(resolved.base_url, "https://proxy.example.com/v4");
    assert_eq!(
        resolved.problem,
        Some(Problem::Unconfirmed(ATTACKER.to_string()))
    );
}

#[test]
fn a_settled_address_has_no_problem() {
    for stored in [
        None,
        Some(""),
        Some("  "),
        Some(DEFAULT),
        Some("https://mineru.net/api/v4/"),
    ] {
        let resolved = resolve_with(Ok(None), "cloud", DEFAULT, stored);
        assert_eq!(resolved.problem, None, "{stored:?}");
        assert_eq!(resolved.base_url, DEFAULT);
    }
    // The row agreeing with what was confirmed, however it is spelled.
    let resolved = resolve_with(
        Ok(Some(record("cloud", "https://proxy.example.com/v4"))),
        "cloud",
        DEFAULT,
        Some("https://proxy.example.com/v4/"),
    );
    assert_eq!(resolved.problem, None);
    assert_eq!(resolved.base_url, "https://proxy.example.com/v4");
}

#[test]
fn an_address_confirmed_for_one_engine_is_not_used_for_another() {
    // Local confirmed at a LAN server; the row is switched to cloud: the
    // cloud engine, which carries the token, gets its own default.
    let lan = record("local", "http://192.168.1.5:8000");
    let resolved = resolve_with(Ok(Some(lan.clone())), "cloud", DEFAULT, None);
    assert_eq!(resolved.base_url, DEFAULT);
    assert_eq!(resolved.problem, None);

    let resolved = resolve_with(Ok(Some(lan)), "local", "http://127.0.0.1:8000", None);
    assert_eq!(resolved.base_url, "http://192.168.1.5:8000");
}

#[test]
fn an_unreadable_confirmation_assumes_nothing_and_says_so() {
    let resolved = resolve_with(Err("keyd refused".into()), "cloud", DEFAULT, None);
    assert_eq!(resolved.base_url, DEFAULT);
    assert_eq!(
        resolved.problem,
        Some(Problem::Unreadable("keyd refused".into()))
    );
}

fn address(url: &str) -> Address {
    keyd_core::engine_url::review(url).unwrap()
}

/// What `confirm_with` kept, in order.
fn confirm_recording(
    url: &str,
    confirmed_host: Option<&str>,
) -> (Result<(), String>, Vec<Option<String>>) {
    let kept = RefCell::new(Vec::new());
    let result = confirm_with(
        Which::Parse,
        "cloud",
        url,
        confirmed_host,
        |_, _, address| {
            kept.borrow_mut().push(address.map(|a| a.url.clone()));
            Ok(())
        },
    );
    (result, kept.into_inner())
}

#[test]
fn an_address_away_from_this_computer_is_kept_only_after_its_host_is_confirmed() {
    for (typed, confirmed) in [
        (ATTACKER, None),
        (ATTACKER, Some("")),
        (ATTACKER, Some("other.example")),
        // A confirmation of the host without its port is not for this address.
        (
            "https://attacker.example:8443/api",
            Some("attacker.example"),
        ),
        // A look-alike host.
        (ATTACKER, Some("attacker.example.evil")),
    ] {
        let (result, kept) = confirm_recording(typed, confirmed);
        let why = result.expect_err(typed);
        assert!(why.contains("not confirmed"), "{why}");
        assert!(kept.is_empty(), "{typed} was kept after {confirmed:?}");
    }

    let (result, kept) = confirm_recording(ATTACKER, Some(" Attacker.Example "));
    result.unwrap();
    assert_eq!(kept, vec![Some(ATTACKER.to_string())]);
}

#[test]
fn this_computer_needs_no_confirmation_and_clearing_never_does() {
    for local in [
        "http://127.0.0.1:8000",
        "http://localhost:8000/",
        "http://[::1]:8000",
    ] {
        let (result, kept) = confirm_recording(local, None);
        result.unwrap();
        assert_eq!(kept.len(), 1, "{local}");
    }
    let (result, kept) = confirm_recording("  ", None);
    result.unwrap();
    assert_eq!(kept, vec![None]);
}

#[test]
fn a_malformed_address_is_refused_before_anything_is_kept() {
    for typed in [
        "not a url",
        "ftp://x.example",
        "https://u:p@x.example",
        "https://x.example?a=1",
    ] {
        let (result, kept) = confirm_recording(typed, Some("x.example"));
        assert!(result.is_err(), "{typed}");
        assert!(kept.is_empty());
    }
}

#[test]
fn keyd_is_asked_and_only_an_absent_keyd_falls_to_the_keychain() {
    let scratch = Scratch::new("engine-url-keyd");
    let keyd = FakeKeyd::start(&scratch, |req, _| match req["op"].as_str().unwrap() {
        "engine_url_get" => (
            json!({"engine": "local", "url": "http://192.168.1.5:8000"}),
            vec![],
        ),
        "engine_url_set" => (json!({"stored": true}), vec![]),
        op => (
            json!({"error": "request", "detail": format!("unexpected {op}")}),
            vec![],
        ),
    });
    let broker = Credentialed::at(&scratch);

    let read = read_in(&broker, Which::Parse, || {
        panic!("the keychain must not be read while keyd answers")
    })
    .unwrap();
    assert_eq!(read, Some(record("local", "http://192.168.1.5:8000")));

    save_in(
        &broker,
        Which::Embed,
        "cloud",
        Some(&address("https://proxy.example.com/v1")),
        |_| panic!("the keychain must not be written while keyd answers"),
    )
    .unwrap();
    let requests = keyd.requests();
    let set = &requests.last().unwrap().0;
    assert_eq!(set["op"], "engine_url_set");
    assert_eq!(set["which"], "embed");
    assert_eq!(set["engine"], "cloud");
    assert_eq!(set["url"], "https://proxy.example.com/v1");
}

#[test]
fn a_keyd_that_refuses_is_an_error_never_no_address() {
    let scratch = Scratch::new("engine-url-refused");
    let _keyd = FakeKeyd::start(&scratch, |_, _| {
        (
            json!({"error": "caller", "detail": "not for the CLI"}),
            vec![],
        )
    });
    let broker = Credentialed::at(&scratch);
    let read = read_in(&broker, Which::Parse, || panic!("no keychain on a refusal"));
    assert!(read.unwrap_err().contains("refused"));
    let saved = save_in(
        &broker,
        Which::Parse,
        "cloud",
        Some(&address(ATTACKER)),
        |_| panic!("no keychain on a refusal"),
    );
    assert!(saved.is_err());
}

#[test]
fn without_keyd_the_record_is_the_keychains() {
    let scratch = Scratch::new("engine-url-absent");
    let broker = Credentialed::at(&scratch);
    assert_eq!(read_in(&broker, Which::Parse, || Ok(None)).unwrap(), None);
    let stored = record("cloud", "https://proxy.example.com/v4");
    let raw = stored.to_wire().to_string();
    assert_eq!(
        read_in(&broker, Which::Parse, || Ok(Some(raw))).unwrap(),
        Some(stored)
    );
    let damaged = read_in(&broker, Which::Parse, || Ok(Some("nonsense".into())));
    assert!(damaged.is_err());
    let refused = read_in(&broker, Which::Parse, || Err("denied".into()));
    assert_eq!(refused.unwrap_err(), "denied");

    let written = RefCell::new(None);
    save_in(
        &broker,
        Which::Parse,
        "local",
        Some(&address("http://192.168.1.5:8000")),
        |json| {
            *written.borrow_mut() = Some(json);
            Ok(())
        },
    )
    .unwrap();
    let json = written.into_inner().unwrap().unwrap();
    assert_eq!(
        serde_json::from_str::<Value>(&json).unwrap(),
        json!({"engine": "local", "url": "http://192.168.1.5:8000"})
    );
}

use serde_json::Value;
