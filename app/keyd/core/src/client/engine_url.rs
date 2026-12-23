//! `engine_url_get` and `engine_url_set`: the engine the student chose for the
//! parser or the embedder, and the address they confirmed for it
//! (`crate::engine_url`). keyd serves the first to the app and the CLI and
//! the second to the app alone.

use serde_json::{json, Value};

use super::{Client, KeydError, OP_TIMEOUT};
use crate::engine_url::{Record, Which};

impl Client {
    /// The engine chosen for `which` and the address confirmed for it, or
    /// `None` when the student has chosen none.
    pub fn engine_url(&self, which: Which) -> Result<Option<Record>, KeydError> {
        let (reply, _) = self.exchange(
            &json!({"op": "engine_url_get", "which": which.wire()}),
            &[],
            Some(OP_TIMEOUT),
        )?;
        match reply.get("engine") {
            Some(Value::Null) => Ok(None),
            Some(_) => Record::from_wire(&reply)
                .map(Some)
                .ok_or_else(|| KeydError::Broken("engine_url_get: malformed answer".into())),
            None => Err(KeydError::Broken("engine_url_get: no answer".into())),
        }
    }

    /// Keeps `engine` as `which`'s, with `url` as its address, or with `None`
    /// its default. Refused (`Caller`) unless the app is the one asking.
    pub fn engine_url_set(
        &self,
        which: Which,
        engine: &str,
        url: Option<&str>,
    ) -> Result<(), KeydError> {
        self.exchange(
            &json!({"op": "engine_url_set", "which": which.wire(), "engine": engine, "url": url}),
            &[],
            Some(OP_TIMEOUT),
        )
        .map(|_| ())
    }
}
