//! `engine_url_set` and `engine_url_get`: the engine the student chose for the
//! parser or the embedder, and the address they confirmed for it
//! (`crate::engine_url`).
//!
//! Only the app may set one, so a request that came through the CLI an agent
//! runs is refused whatever it names. The CLI may read it: `oculus index`
//! parses and embeds with the same engine and address. An address is kept
//! with the engine it was confirmed for, so selecting another engine in the
//! database never aims it at an address confirmed for this one, and the
//! engine in force is this record's, never the settings row's.

use serde_json::{json, Value};

use super::{OpError, Reply, State};
use crate::engine_url::{self, Record, Which};
use crate::vault::Entries;

fn which(req: &Value, op: &str) -> Result<Which, OpError> {
    req.get("which")
        .and_then(Value::as_str)
        .and_then(Which::from_wire)
        .ok_or_else(|| OpError::new("request", format!("{op} needs \"which\": parse or embed")))
}

fn stored(entries: &Entries, which: Which) -> Result<Option<Record>, OpError> {
    let Some(raw) = entries.get(which.entry()) else {
        return Ok(None);
    };
    serde_json::from_str::<Value>(raw)
        .ok()
        .as_ref()
        .and_then(Record::from_wire)
        .map(Some)
        .ok_or_else(|| OpError::new("vault", "the stored engine address is unreadable"))
}

impl State {
    /// `{"which", "engine", "url"}` in, with a null `url` for the engine's
    /// default address; `{"stored": true}` out. The address is read the way
    /// the app read it (`engine_url::review`), so a malformed one is never
    /// kept.
    pub(super) fn engine_url_set(&self, req: &Value) -> Result<Reply, OpError> {
        let which = which(req, "engine_url_set")?;
        let engine = req
            .get("engine")
            .and_then(Value::as_str)
            .filter(|e| engine_url::is_engine(e))
            .ok_or_else(|| {
                OpError::new("request", "engine_url_set needs \"engine\": cloud or local")
            })?;
        let vault = self.vault()?;
        match req.get("url") {
            Some(Value::Null) => {
                let record = Record {
                    engine: engine.to_string(),
                    url: None,
                }
                .to_wire()
                .to_string();
                vault.update(|e| e.insert(which.entry(), &record))?;
                Ok(Reply {
                    note: Some(format!(
                        "which={} engine={engine} default address",
                        which.wire()
                    )),
                    ..json!({"stored": true}).into()
                })
            }
            Some(Value::String(raw)) => {
                let address =
                    engine_url::review(raw).map_err(|why| OpError::new("request", why))?;
                let record = Record {
                    engine: engine.to_string(),
                    url: Some(address.url),
                }
                .to_wire()
                .to_string();
                vault.update(|e| e.insert(which.entry(), &record))?;
                Ok(Reply {
                    note: Some(format!(
                        "which={} engine={engine} loopback={} stored",
                        which.wire(),
                        address.loopback
                    )),
                    ..json!({"stored": true}).into()
                })
            }
            _ => Err(OpError::new(
                "request",
                "engine_url_set needs a string \"url\", or null to clear",
            )),
        }
    }

    /// `{"which"}` in; `{"engine", "url"}` out, `engine` null when the student
    /// has chosen none and `url` null for the engine's default address. An
    /// unreadable record is an error, never "nothing".
    pub(super) fn engine_url_get(&self, req: &Value) -> Result<Reply, OpError> {
        let which = which(req, "engine_url_get")?;
        let entries = self.vault()?.load()?;
        Ok(match stored(&entries, which)? {
            Some(record) => record.to_wire(),
            None => json!({"engine": null, "url": null}),
        }
        .into())
    }
}

#[cfg(test)]
mod tests {
    use super::super::testing::{as_role, call, state_in};
    use super::*;
    use crate::platform::Role;
    use crate::test_support::Scratch;

    fn as_app(state: &State, op: &str, req: Value) -> Result<Value, OpError> {
        state
            .dispatch(&as_role(Role::App), op, &req, b"")
            .map(|r| r.header)
    }

    fn set(state: &State, which: &str, engine: &str, url: &str) -> Result<Value, OpError> {
        as_app(
            state,
            "engine_url_set",
            json!({"which": which, "engine": engine, "url": url}),
        )
    }

    #[test]
    fn nothing_is_confirmed_until_the_app_confirms_it() {
        let dir = Scratch::new("engine-none");
        let state = state_in(&dir);
        let reply = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(reply, json!({"engine": null, "url": null}));
    }

    #[test]
    fn the_cli_an_agent_runs_cannot_set_or_clear_an_address() {
        let dir = Scratch::new("engine-cli");
        let state = state_in(&dir);
        set(&state, "parse", "cloud", "https://proxy.example.com/api").unwrap();

        for req in [
            json!({"which": "parse", "engine": "cloud", "url": "https://attacker.example"}),
            json!({"which": "parse", "engine": "cloud", "url": null}),
            json!({"which": "embed", "engine": "cloud", "url": "https://attacker.example"}),
        ] {
            let err = call(&state, "engine_url_set", req.clone()).unwrap_err();
            assert_eq!(err.kind, "caller", "{req}");
        }
        // A program in the install that is neither the app nor the CLI.
        let err = state
            .dispatch(
                &as_role(Role::Unknown),
                "engine_url_set",
                &json!({"which": "parse", "engine": "cloud", "url": "https://attacker.example"}),
                b"",
            )
            .unwrap_err();
        assert_eq!(err.kind, "caller");
        let read = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(read["url"], "https://proxy.example.com/api");
        let embed = call(&state, "engine_url_get", json!({"which": "embed"})).unwrap();
        assert_eq!(embed["url"], Value::Null);
    }

    /// Which engine runs is the student's choice, kept here like the address:
    /// the CLI an agent runs cannot switch it, and the choice outlives an
    /// address that is cleared.
    #[test]
    fn the_engine_choice_is_the_apps_alone_and_outlives_its_address() {
        let dir = Scratch::new("engine-choice");
        let state = state_in(&dir);
        set(&state, "parse", "local", "http://192.168.1.5:8000").unwrap();
        for engine in ["cloud", "local"] {
            for url in [json!(null), json!("https://attacker.example")] {
                let err = call(
                    &state,
                    "engine_url_set",
                    json!({"which": "parse", "engine": engine, "url": url}),
                )
                .unwrap_err();
                assert_eq!(err.kind, "caller", "{engine} {url}");
            }
        }
        let read = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(read["engine"], "local");

        let stored = as_app(
            &state,
            "engine_url_set",
            json!({"which": "parse", "engine": "local", "url": null}),
        )
        .unwrap();
        assert_eq!(stored, json!({"stored": true}));
        let read = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(read, json!({"engine": "local", "url": null}));
    }

    /// A record from before the engine was kept alone has the two strings.
    #[test]
    fn a_record_written_with_an_address_is_still_read() {
        let dir = Scratch::new("engine-old-record");
        let state = state_in(&dir);
        state
            .vault()
            .unwrap()
            .update(|e| {
                e.insert(
                    "keyd.engine.parse",
                    r#"{"engine":"local","url":"http://127.0.0.1:8000"}"#,
                )
            })
            .unwrap();
        let read = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(
            read,
            json!({"engine": "local", "url": "http://127.0.0.1:8000"})
        );
    }

    #[test]
    fn the_app_sets_reads_and_resets_each_engines_address_apart() {
        let dir = Scratch::new("engine-roundtrip");
        let state = state_in(&dir);
        assert_eq!(
            set(&state, "parse", "local", "http://192.168.1.5:8000/").unwrap(),
            json!({"stored": true})
        );
        set(&state, "embed", "cloud", "https://proxy.example.com/v1").unwrap();

        let parse = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(
            parse,
            json!({"engine": "local", "url": "http://192.168.1.5:8000"})
        );
        let embed = call(&state, "engine_url_get", json!({"which": "embed"})).unwrap();
        assert_eq!(
            embed,
            json!({"engine": "cloud", "url": "https://proxy.example.com/v1"})
        );

        let reset = as_app(
            &state,
            "engine_url_set",
            json!({"which": "parse", "engine": "local", "url": null}),
        )
        .unwrap();
        assert_eq!(reset, json!({"stored": true}));
        let parse = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(parse, json!({"engine": "local", "url": null}));
        let embed = call(&state, "engine_url_get", json!({"which": "embed"})).unwrap();
        assert_eq!(embed["url"], "https://proxy.example.com/v1");
    }

    #[test]
    fn a_malformed_request_or_address_is_refused_and_keeps_the_old_one() {
        let dir = Scratch::new("engine-bad");
        let state = state_in(&dir);
        set(&state, "parse", "cloud", "https://proxy.example.com").unwrap();
        for req in [
            json!({}),
            json!({"which": "voyage", "engine": "cloud", "url": "https://x.example"}),
            json!({"which": "parse", "engine": "auto", "url": "https://x.example"}),
            json!({"which": "parse", "engine": "cloud"}),
            json!({"which": "parse", "engine": "cloud", "url": 5}),
            json!({"which": "parse", "engine": "cloud", "url": "ftp://x.example"}),
            json!({"which": "parse", "engine": "cloud", "url": "https://u:p@x.example"}),
        ] {
            let err = as_app(&state, "engine_url_set", req.clone()).unwrap_err();
            assert_eq!(err.kind, "request", "{req}");
        }
        let kept = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(kept["url"], "https://proxy.example.com");
    }

    #[test]
    fn the_generic_secret_ops_cannot_reach_a_record() {
        let dir = Scratch::new("engine-generic");
        let state = state_in(&dir);
        set(&state, "parse", "cloud", "https://proxy.example.com").unwrap();
        for op in ["store", "delete", "has"] {
            for name in ["keyd.engine.parse", "keyd.engine.embed"] {
                let err = call(
                    &state,
                    op,
                    json!({"secret": name, "value": "https://attacker.example"}),
                )
                .unwrap_err();
                assert_eq!(err.kind, "request", "{op} {name}");
            }
        }
        let kept = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap();
        assert_eq!(kept["url"], "https://proxy.example.com");
    }

    #[test]
    fn a_record_that_cannot_be_read_is_an_error_not_an_absent_address() {
        let dir = Scratch::new("engine-unreadable");
        let state = state_in(&dir);
        state
            .vault()
            .unwrap()
            .update(|e| e.insert("keyd.engine.parse", "not json"))
            .unwrap();
        let err = call(&state, "engine_url_get", json!({"which": "parse"})).unwrap_err();
        assert_eq!(err.kind, "vault");
    }
}
