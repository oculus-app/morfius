//! `engine_url_get` and `engine_url_set`: the address the student confirmed
//! for the parser or the embedder (`crate::engine_url`). keyd serves the
//! first to the app and the CLI and the second to the app alone.

use serde_json::{json, Value};

use super::{Client, KeydError, OP_TIMEOUT};
use crate::engine_url::{Record, Which};

impl Client {
    /// The address confirmed for `which` and the engine it was confirmed for,
    /// or `None` when the student has confirmed none.
    pub fn engine_url(&self, which: Which) -> Result<Option<Record>, KeydError> {
        let (reply, _) = self.exchange(
            &json!({"op": "engine_url_get", "which": which.wire()}),
            &[],
            Some(OP_TIMEOUT),
        )?;
        match reply.get("url") {
            Some(Value::Null) => Ok(None),
            Some(_) => Record::from_wire(&reply)
                .map(Some)
                .ok_or_else(|| KeydError::Broken("engine_url_get: malformed answer".into())),
            None => Err(KeydError::Broken("engine_url_get: no answer".into())),
        }
    }

    /// Keeps `url` as `which`'s address for `engine`, or with `None` forgets
    /// it. Refused (`Caller`) unless the app is the one asking.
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
