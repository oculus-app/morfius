//! The client side of `oculus-keyd`: `has`, `store`, `delete` and `forward`
//! (buffered with `send`, streamed with `send_stream`), `session_*` for the login
//! sessions (`session`), `site_set` for the university (`site`),
//! `engine_url` for the confirmed parser and embedder addresses,
//! `purge_retired` for secrets nothing reads any more (`retired`), the check
//! every credential call passes first (`bound`),
//! `webcrypto_key` for WebKit's master key (`webcrypto`), pooling idle
//! connections across calls, and the `ping` that
//! `oculus keyd status` sends. The app re-exports it as
//! `credentials::Credentialed`.
//!
//! `KeydError::Absent` (nothing at the endpoint, or nothing listening on it)
//! means keyd is not installed, and is the only error a caller may answer by
//! going to the keychain itself. Every other error surfaces, and a login
//! session has no such fallback: it is only ever used through keyd.

use std::fmt;
use std::io::{self, BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};

use crate::framing::{self, MAX_REPLY_LINE};
use crate::paths;
use crate::platform::{self, Conn, ConnectError};

/// For `has`, `store` and `delete`: long enough to answer
/// the keychain prompt keyd raises on its first read after an update.
pub const OP_TIMEOUT: Duration = Duration::from_secs(60);

/// For `ping`, a probe: it does no work, so a reply this late means keyd is
/// wedged. launchd's cold start is about a second and a half.
const PING_TIMEOUT: Duration = Duration::from_secs(10);

/// For a request through a session route (`canvas`, `ed`). The timeout bounds
/// each read; keyd's own stall detector (180 s) bounds a download.
pub const SESSION_TIMEOUT: Option<Duration> = Some(Duration::from_secs(600));

pub mod bound;
mod engine_url;
mod link;
pub mod retired;
mod session;
mod site;
mod stream;
mod webcrypto;

#[cfg(all(test, feature = "server"))]
mod against_link;
#[cfg(all(test, feature = "server"))]
mod against_session;
#[cfg(all(test, feature = "server"))]
mod against_webcrypto;

pub use crate::link::{LinkError, LinkResponse};
pub use session::{SessionCookies, SessionStatus};
pub use site::SiteChange;
pub use stream::{StreamBody, StreamedResponse};
pub use webcrypto::ServedKey;

pub use crate::session::Kind as SessionKind;

/// Maximum idle connections held per `Client` (shared across clones).
const MAX_IDLE: usize = 8;

type Connect = dyn Fn() -> Result<Conn, ConnectError> + Send + Sync;

#[derive(Clone)]
pub struct Client {
    endpoint: PathBuf,
    connect: Arc<Connect>,
    pool: Arc<Mutex<Vec<Conn>>>,
}

impl fmt::Debug for Client {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Client")
            .field("endpoint", &self.endpoint)
            .finish_non_exhaustive()
    }
}

/// Why keyd did not answer. The kinds mirror keyd's wire errors; `Broken` is
/// a connection that failed or a reply that made no sense.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum KeydError {
    Absent,
    Keychain(String),
    Missing(String),
    Upstream(String),
    Request(String),
    Caller(String),
    Vault(String),
    /// keyd has not taken the profile's university, or serves another one,
    /// so no credential may go through it (`bound`).
    Site(String),
    Broken(String),
}

impl fmt::Display for KeydError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            KeydError::Absent => f.write_str("oculus-keyd is not installed"),
            KeydError::Keychain(d) => write!(f, "the keychain refused oculus-keyd ({d})"),
            KeydError::Missing(d) => write!(f, "oculus-keyd holds no such key ({d})"),
            KeydError::Upstream(d) => write!(f, "oculus-keyd got no answer ({d})"),
            KeydError::Request(d) => write!(f, "oculus-keyd refused the request ({d})"),
            KeydError::Caller(d) => write!(f, "oculus-keyd refused this program ({d})"),
            KeydError::Vault(d) => write!(f, "oculus-keyd could not use its vault ({d})"),
            KeydError::Site(d) => f.write_str(d),
            KeydError::Broken(d) => write!(f, "oculus-keyd: {d}"),
        }
    }
}

/// What the origin answered through `forward`, whatever the status. Header
/// names are lowercase.
#[derive(Debug, Clone)]
pub struct RawResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

impl RawResponse {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(k, _)| k.eq_ignore_ascii_case(name))
            .map(|(_, v)| v.as_str())
    }
}

/// Why one attempt on a connection failed. `Unsent` is a write that keyd
/// never took whole; `ClosedBeforeReply` is a close or reset before any reply
/// byte, after a request keyd may have read. Neither is a timeout.
enum AttemptError {
    Unsent(KeydError),
    ClosedBeforeReply(KeydError),
    Other(KeydError),
}

impl AttemptError {
    fn into_error(self) -> KeydError {
        match self {
            AttemptError::Unsent(e)
            | AttemptError::ClosedBeforeReply(e)
            | AttemptError::Other(e) => e,
        }
    }
}

/// Whether sending `header` a second time changes nothing: a read-only op, or
/// a `forward` of a GET. keyd killed mid-request closes the connection with
/// no reply, and a POST it had already sent upstream must not go twice.
fn repeatable(header: &Value) -> bool {
    match header["op"].as_str() {
        Some("ping" | "has" | "session_get" | "session_status" | "engine_url_get") => true,
        Some("forward") => header["method"].as_str() == Some("GET"),
        _ => false,
    }
}

fn is_timeout(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::TimedOut | io::ErrorKind::WouldBlock
    )
}

fn is_dead_peer(e: &io::Error) -> bool {
    matches!(
        e.kind(),
        io::ErrorKind::ConnectionReset
            | io::ErrorKind::BrokenPipe
            | io::ErrorKind::ConnectionAborted
            | io::ErrorKind::UnexpectedEof
    )
}

impl Client {
    /// keyd serving `data_dir`, at its endpoint (`paths::socket`).
    pub fn at(data_dir: &Path) -> Self {
        let endpoint = paths::socket(data_dir);
        let target = endpoint.clone();
        Self::with_connector(endpoint, Arc::new(move || platform::connect(&target)))
    }

    fn with_connector(endpoint: PathBuf, connect: Arc<Connect>) -> Self {
        Client {
            endpoint,
            connect,
            pool: Arc::new(Mutex::new(Vec::new())),
        }
    }

    fn take_idle(&self) -> Option<Conn> {
        self.pool.lock().unwrap_or_else(|p| p.into_inner()).pop()
    }

    fn put_idle(&self, conn: Conn) {
        let mut pool = self.pool.lock().unwrap_or_else(|p| p.into_inner());
        if pool.len() < MAX_IDLE {
            pool.push(conn);
        }
    }

    fn clear_idle(&self) {
        self.pool.lock().unwrap_or_else(|p| p.into_inner()).clear();
    }

    #[cfg(test)]
    pub(crate) fn idle_count(&self) -> usize {
        self.pool.lock().unwrap_or_else(|p| p.into_inner()).len()
    }

    pub fn has(&self, secret: &str) -> Result<bool, KeydError> {
        let (reply, _) = self.exchange(
            &json!({"op": "has", "secret": secret}),
            &[],
            Some(OP_TIMEOUT),
        )?;
        reply
            .get("has")
            .and_then(Value::as_bool)
            .ok_or_else(|| KeydError::Broken("has: no answer".into()))
    }

    pub fn store(&self, secret: &str, value: &str) -> Result<(), KeydError> {
        self.exchange(
            &json!({"op": "store", "secret": secret, "value": value}),
            &[],
            Some(OP_TIMEOUT),
        )
        .map(|_| ())
    }

    /// True when a value was there.
    pub fn delete(&self, secret: &str) -> Result<bool, KeydError> {
        let (reply, _) = self.exchange(
            &json!({"op": "delete", "secret": secret}),
            &[],
            Some(OP_TIMEOUT),
        )?;
        Ok(reply
            .get("existed")
            .and_then(Value::as_bool)
            .unwrap_or(false))
    }

    /// One request to `route`'s origin (`voyage`, `mineru`, `groq`, `canvas`
    /// or `ed`) with keyd adding the credential, and the whole answer
    /// buffered. `timeout` bounds each read and write, as the caller's own
    /// HTTP timeout did; `None` waits for ever, for a caller that has no
    /// timeout of its own. A session route takes `SESSION_TIMEOUT`. An answer
    /// of any status is `Ok`; a redirect is returned, never followed.
    pub fn send(
        &self,
        route: &str,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: &[u8],
        timeout: Option<Duration>,
    ) -> Result<RawResponse, KeydError> {
        let header = forward_header(route, method, path, headers, body.len(), false)?;
        let (reply, body) = self.exchange(&header, body, timeout)?;
        let (status, headers) = forward_head(&reply)?;
        Ok(RawResponse {
            status,
            headers,
            body,
        })
    }

    /// keyd's `ping` reply (version, source hash, pid), or why there is none,
    /// in words for `oculus keyd status`. Connecting starts keyd where the
    /// OS has it registered; keyd answers without opening the vault.
    pub fn ping(&self) -> Result<Value, String> {
        let conn = (self.connect)().map_err(|e| format!("{}: {e}", self.endpoint.display()))?;
        match self
            .over(conn, &json!({"op": "ping"}), &[], Some(PING_TIMEOUT))
            .map_err(AttemptError::into_error)
        {
            Ok((reply, _, _)) => Ok(reply),
            Err(KeydError::Broken(d)) => Err(d),
            Err(e) => Err(format!("keyd refused ping ({}): {}", e.kind(), e.detail())),
        }
    }

    /// Opens a connection to keyd; `Absent` when nothing is there.
    fn connect(&self) -> Result<Conn, KeydError> {
        (self.connect)().map_err(|e| match e {
            ConnectError::Absent(_) => KeydError::Absent,
            ConnectError::Broken(d) => {
                KeydError::Broken(format!("connecting to {}: {d}", self.endpoint.display()))
            }
        })
    }

    /// Writes the header line and `body` straight from the caller's buffer,
    /// then reads the reply's header line and body. Reuses an idle pooled
    /// connection when one is available, retrying once on a fresh connection
    /// if a pooled connection died before any reply byte arrived.
    fn exchange(
        &self,
        header: &Value,
        body: &[u8],
        timeout: Option<Duration>,
    ) -> Result<(Value, Vec<u8>), KeydError> {
        if let Some(conn) = self.take_idle() {
            match self.over(conn, header, body, timeout) {
                Ok((reply, out, reusable)) => {
                    if let Some(conn) = reusable {
                        self.put_idle(conn);
                    }
                    return Ok((reply, out));
                }
                // The other pooled connections were to the same keyd.
                Err(AttemptError::Unsent(_)) => self.clear_idle(),
                Err(AttemptError::ClosedBeforeReply(e)) => {
                    self.clear_idle();
                    if !repeatable(header) {
                        return Err(e);
                    }
                }
                Err(AttemptError::Other(e)) => return Err(e),
            }
        }
        let conn = self.connect()?;
        let (reply, out, reusable) = self
            .over(conn, header, body, timeout)
            .map_err(AttemptError::into_error)?;
        if let Some(conn) = reusable {
            self.put_idle(conn);
        }
        Ok((reply, out))
    }

    fn over(
        &self,
        conn: Conn,
        header: &Value,
        body: &[u8],
        timeout: Option<Duration>,
    ) -> Result<(Value, Vec<u8>, Option<Conn>), AttemptError> {
        let (reply, len, mut stream) = self.send_head(conn, header, body, timeout)?;
        let out = framing::read_body(&mut stream, len).map_err(|e| {
            AttemptError::Other(KeydError::Broken(format!("reading the reply: {e}")))
        })?;
        let reusable = stream.buffer().is_empty().then(|| stream.into_inner());
        Ok((reply, out, reusable))
    }

    /// Sends the request and reads the reply's header line, turning keyd's
    /// error replies into `KeydError`. The reader is left at the first byte
    /// after the line, `len` being the body it announced.
    fn request(
        &self,
        conn: Conn,
        header: &Value,
        body: &[u8],
        timeout: Option<Duration>,
    ) -> Result<(Value, u64, BufReader<Conn>), KeydError> {
        self.send_head(conn, header, body, timeout)
            .map_err(AttemptError::into_error)
    }

    fn send_head(
        &self,
        conn: Conn,
        header: &Value,
        body: &[u8],
        timeout: Option<Duration>,
    ) -> Result<(Value, u64, BufReader<Conn>), AttemptError> {
        conn.set_timeout(timeout).ok();
        let mut stream = BufReader::new(conn);
        if let Err(e) = framing::write_frame(stream.get_mut(), header, body) {
            let err = KeydError::Broken(format!("sending: {e}"));
            return Err(if is_timeout(&e) {
                AttemptError::Other(err)
            } else {
                AttemptError::Unsent(err)
            });
        }

        // Peek the first reply chunk while the buffer is empty so we can tell
        // a dead peer (0 bytes / reset) from a mid-reply failure or timeout.
        loop {
            match stream.fill_buf() {
                Ok(&[]) => {
                    return Err(AttemptError::ClosedBeforeReply(KeydError::Broken(
                        "the connection closed without a reply".into(),
                    )));
                }
                Ok(_) => break,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(e) => {
                    let err = KeydError::Broken(format!("reading the reply: read: {e}"));
                    return Err(if is_dead_peer(&e) {
                        AttemptError::ClosedBeforeReply(err)
                    } else {
                        AttemptError::Other(err)
                    });
                }
            }
        }

        let line = framing::read_line(&mut stream, MAX_REPLY_LINE)
            .map_err(|e| AttemptError::Other(KeydError::Broken(format!("reading the reply: {e}"))))?
            .ok_or_else(|| {
                AttemptError::Other(KeydError::Broken(
                    "the connection closed without a reply".into(),
                ))
            })?;
        let (reply, len) = framing::parse_header(&line)
            .map_err(|e| AttemptError::Other(KeydError::Broken(format!("the reply: {e}"))))?;
        if let Some(kind) = reply.get("error").and_then(Value::as_str) {
            let detail = reply
                .get("detail")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            return Err(AttemptError::Other(match kind {
                "keychain" => KeydError::Keychain(detail),
                "missing" => KeydError::Missing(detail),
                "upstream" => KeydError::Upstream(detail),
                "request" => KeydError::Request(detail),
                "caller" => KeydError::Caller(detail),
                "vault" => KeydError::Vault(detail),
                "site" => KeydError::Site(detail),
                other => KeydError::Broken(format!("{other}: {detail}")),
            }));
        }
        Ok((reply, len, stream))
    }
}

/// A `forward` request's header line. A session route's names the Canvas
/// origin the session is for, once the process's check passes (`bound`).
fn forward_header(
    route: &str,
    method: &str,
    path: &str,
    headers: &[(&str, &str)],
    body_len: usize,
    stream: bool,
) -> Result<Value, KeydError> {
    let canvas = if bound::is_session_route(route) {
        bound::canvas()?
    } else {
        None
    };
    let mut header = json!({
        "op": "forward",
        "secret": route,
        "method": method,
        "path": path,
        "headers": headers.iter().map(|(k, v)| [*k, *v]).collect::<Vec<_>>(),
        "body_len": body_len,
    });
    if stream {
        header["stream"] = json!(true);
    }
    if let Some(canvas) = canvas {
        header["canvas"] = json!(canvas);
    }
    Ok(header)
}

/// A `forward` reply's status and headers.
type ForwardHead = (u16, Vec<(String, String)>);

fn forward_head(reply: &Value) -> Result<ForwardHead, KeydError> {
    let status = reply
        .get("status")
        .and_then(Value::as_u64)
        .and_then(|s| u16::try_from(s).ok())
        .ok_or_else(|| KeydError::Broken("forward: no status".into()))?;
    let headers = reply
        .get("headers")
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(|pair| {
                    Some((
                        pair.get(0)?.as_str()?.to_string(),
                        pair.get(1)?.as_str()?.to_string(),
                    ))
                })
                .collect()
        })
        .unwrap_or_default();
    Ok((status, headers))
}

impl KeydError {
    /// The wire kind this error came from.
    pub fn kind(&self) -> &'static str {
        match self {
            KeydError::Absent => "absent",
            KeydError::Keychain(_) => "keychain",
            KeydError::Missing(_) => "missing",
            KeydError::Upstream(_) => "upstream",
            KeydError::Request(_) => "request",
            KeydError::Caller(_) => "caller",
            KeydError::Vault(_) => "vault",
            KeydError::Site(_) => "site",
            KeydError::Broken(_) => "broken",
        }
    }

    fn detail(&self) -> &str {
        match self {
            KeydError::Absent => "",
            KeydError::Keychain(d)
            | KeydError::Missing(d)
            | KeydError::Upstream(d)
            | KeydError::Request(d)
            | KeydError::Caller(d)
            | KeydError::Vault(d)
            | KeydError::Site(d)
            | KeydError::Broken(d) => d,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::memory;
    use std::io::Write;
    use std::sync::Mutex;

    /// Every request a stand-in keyd saw: header, then body.
    type Seen = Arc<Mutex<Vec<(Value, Vec<u8>)>>>;

    /// A client of a stand-in keyd that answers each request with `handler`,
    /// and every request it saw.
    fn fake_keyd<H>(handler: H) -> (Client, Seen)
    where
        H: Fn(&Value, &[u8]) -> (Value, Vec<u8>) + Send + Sync + 'static,
    {
        let (client, seen, _) = fake_keyd_timed(handler);
        (client, seen)
    }

    /// `fake_keyd`, and every timeout the client set on its connections.
    fn fake_keyd_timed<H>(handler: H) -> (Client, Seen, memory::Timeouts)
    where
        H: Fn(&Value, &[u8]) -> (Value, Vec<u8>) + Send + Sync + 'static,
    {
        let (listener, connector) = memory::listener();
        let timeouts = connector.timeouts();
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = seen.clone();
        std::thread::spawn(move || loop {
            let mut stream = BufReader::new(listener.accept().unwrap());
            while let Ok(Some(line)) = framing::read_line(&mut stream, framing::MAX_LINE) {
                let (header, len) = framing::parse_header(&line).unwrap();
                let body = framing::read_body(&mut stream, len).unwrap();
                let (reply, out) = handler(&header, &body);
                log.lock().unwrap().push((header, body));
                framing::write_frame(stream.get_mut(), &reply, &out).ok();
            }
        });
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || Ok(connector.connect())),
        );
        (client, seen, timeouts)
    }

    /// A client whose every connect fails with `error`.
    fn unreachable(error: ConnectError) -> Client {
        Client::with_connector(
            PathBuf::from("/d/keyd.sock"),
            Arc::new(move || Err(error.clone())),
        )
    }

    #[test]
    fn absent_is_absent_and_any_other_connect_failure_is_broken() {
        assert_eq!(
            unreachable(ConnectError::Absent("ENOENT".into()))
                .has("voyage")
                .unwrap_err(),
            KeydError::Absent
        );
        let err = unreachable(ConnectError::Broken("EPERM".into()))
            .has("voyage")
            .unwrap_err();
        assert_eq!(
            err,
            KeydError::Broken("connecting to /d/keyd.sock: EPERM".into())
        );
    }

    #[test]
    fn ops_and_their_errors_come_back_by_kind() {
        let (broker, seen) = fake_keyd(|req, _| match req["op"].as_str().unwrap() {
            "has" => (json!({"has": true}), vec![]),
            "store" => (
                json!({"error": "keychain", "detail": "OSStatus -128"}),
                vec![],
            ),
            "delete" => (json!({"existed": true}), vec![]),
            _ => (json!({"error": "nonsense"}), vec![]),
        });
        assert!(broker.has("voyage").unwrap());
        assert_eq!(
            broker.store("voyage", "pa-x").unwrap_err(),
            KeydError::Keychain("OSStatus -128".into())
        );
        assert!(broker.delete("voyage").unwrap());
        assert!(matches!(
            broker.send("voyage", "GET", "/v1/x", &[], b"", Some(OP_TIMEOUT)),
            Err(KeydError::Broken(_))
        ));
        assert_eq!(
            seen.lock().unwrap()[1].0,
            json!({"op": "store", "secret": "voyage", "value": "pa-x"})
        );
    }

    #[test]
    fn webcrypto_key_returns_the_16_bytes_or_an_error_never_a_bad_key() {
        let (broker, seen) = fake_keyd(|req, _| match req["app"].as_str().unwrap() {
            "app" => (
                json!({"key": "Zm9vYmFyZm9vYmFyZm9vYg==", "source": "keychain"}),
                vec![],
            ),
            "denied" => (
                json!({"error": "keychain", "detail": "reading x: OSStatus -128"}),
                vec![],
            ),
            "other" => (
                json!({"error": "caller", "detail": "not that application"}),
                vec![],
            ),
            "short" => (json!({"key": "Zm9vYmFy", "source": "vault"}), vec![]),
            "number" => (json!({"key": 7}), vec![]),
            _ => (json!({"source": "vault"}), vec![]),
        });
        let served = broker.webcrypto_key("app").unwrap();
        assert_eq!(served.key.bytes(), b"foobarfoobarfoob");
        assert_eq!(served.source, "keychain");
        assert!(!format!("{served:?}").contains("foob"));
        assert_eq!(
            seen.lock().unwrap()[0].0,
            json!({"op": "webcrypto_key", "app": "app"})
        );
        assert_eq!(
            broker.webcrypto_key("denied").unwrap_err(),
            KeydError::Keychain("reading x: OSStatus -128".into())
        );
        assert!(matches!(
            broker.webcrypto_key("other"),
            Err(KeydError::Caller(_))
        ));
        for bad in ["short", "number", "missing"] {
            let err = broker.webcrypto_key(bad).unwrap_err();
            assert!(matches!(err, KeydError::Broken(_)), "{bad}");
            assert!(!err.to_string().contains("Zm9v"), "{err}");
        }
        assert_eq!(
            unreachable(ConnectError::Absent("ENOENT".into()))
                .webcrypto_key("app")
                .unwrap_err(),
            KeydError::Absent
        );
    }

    #[test]
    fn a_forward_carries_its_body_both_ways() {
        let (broker, seen) = fake_keyd(|_, body| {
            let back: Vec<u8> = body.iter().rev().copied().collect();
            (
                json!({"status": 429, "headers": [["retry-after", "7"], ["content-type", "text/plain"]], "body_len": back.len()}),
                back,
            )
        });
        let body: Vec<u8> = (0..2_000_000u32).map(|i| (i % 253) as u8).collect();
        let answer = broker
            .send(
                "voyage",
                "POST",
                "/v1/x",
                &[("Content-Type", "application/json")],
                &body,
                Some(Duration::from_secs(10)),
            )
            .unwrap();
        assert_eq!(answer.status, 429);
        assert_eq!(answer.header("Retry-After"), Some("7"));
        assert_eq!(answer.body, body.iter().rev().copied().collect::<Vec<_>>());

        let (header, sent) = &seen.lock().unwrap()[0];
        assert_eq!(header["op"], "forward");
        assert_eq!(header["path"], "/v1/x");
        assert_eq!(
            header["headers"],
            json!([["Content-Type", "application/json"]])
        );
        assert_eq!(header["body_len"], body.len());
        assert_eq!(sent, &body);
    }

    /// A stand-in keyd that answers its one connection with `reply` and closes.
    fn answers_once(reply: &'static [u8]) -> Client {
        let (listener, connector) = memory::listener();
        std::thread::spawn(move || {
            let mut stream = BufReader::new(listener.accept().unwrap());
            framing::read_line(&mut stream, framing::MAX_LINE).unwrap();
            stream.get_mut().write_all(reply).unwrap();
        });
        Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || Ok(connector.connect())),
        )
    }

    #[test]
    fn a_connection_that_drops_is_broken_not_absent() {
        let err = answers_once(b"{\"status\":200,\"body_len\":10}\nabc")
            .send(
                "voyage",
                "POST",
                "/v1/x",
                &[],
                b"",
                Some(Duration::from_secs(10)),
            )
            .unwrap_err();
        assert!(matches!(err, KeydError::Broken(_)), "{err:?}");
        let err = answers_once(b"").has("voyage").unwrap_err();
        assert_eq!(
            err,
            KeydError::Broken("the connection closed without a reply".into())
        );
    }

    #[test]
    fn a_reply_that_never_comes_times_out_as_broken() {
        let (listener, connector) = memory::listener();
        let held = std::thread::spawn(move || listener.accept().unwrap());
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || Ok(connector.connect())),
        );
        let started = std::time::Instant::now();
        let err = client
            .send(
                "voyage",
                "GET",
                "/v1/x",
                &[],
                b"",
                Some(Duration::from_millis(100)),
            )
            .unwrap_err();
        assert!(matches!(err, KeydError::Broken(_)), "{err:?}");
        assert!(started.elapsed() < Duration::from_secs(5));
        drop(held);
    }

    #[test]
    fn ping_returns_keyd_reply_or_its_error() {
        let reply = answers_once(b"{\"version\":\"0.1.0\",\"source_hash\":\"ab\",\"pid\":7}\n")
            .ping()
            .unwrap();
        assert_eq!(reply["pid"], 7);

        let err = answers_once(b"{\"error\":\"caller\",\"detail\":\"outside the bundle\"}\n")
            .ping()
            .unwrap_err();
        assert!(
            err.contains("caller") && err.contains("outside the bundle"),
            "{err}"
        );

        let err = unreachable(ConnectError::Absent("No such file or directory".into()))
            .ping()
            .unwrap_err();
        assert_eq!(err, "/d/keyd.sock: No such file or directory");
    }

    #[test]
    fn every_op_but_a_forward_sets_the_op_timeout() {
        let (broker, _, timeouts) = fake_keyd_timed(|req, _| match req["op"].as_str().unwrap() {
            "has" => (json!({"has": true}), vec![]),
            "forward" => (json!({"status": 200, "headers": [], "body_len": 0}), vec![]),
            _ => (json!({"stored": true, "existed": false}), vec![]),
        });
        let set = || std::mem::take(&mut *timeouts.lock().unwrap());

        broker.has("voyage").unwrap();
        broker.store("voyage", "pa-x").unwrap();
        broker.delete("voyage").unwrap();
        assert_eq!(set(), vec![Some(OP_TIMEOUT); 3]);

        // A forward keeps the caller's own timeout, or none.
        let own = Duration::from_secs(300);
        broker
            .send("voyage", "GET", "/v1/x", &[], b"", Some(own))
            .unwrap();
        broker
            .send("voyage", "GET", "/v1/x", &[], b"", None)
            .unwrap();
        assert_eq!(set(), [Some(own), None]);
    }

    #[test]
    fn client_is_send_and_sync() {
        fn assert_send_sync<T: Send + Sync>() {}
        assert_send_sync::<Client>();
    }

    #[test]
    fn dead_pooled_connection_retries_once_and_clears_stale_pool() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let connects = Arc::new(AtomicUsize::new(0));
        let handled = Arc::new(AtomicUsize::new(0));
        let (listener, connector) = memory::listener();
        let handled_srv = handled.clone();
        // Server closes the connection right after answering one request on
        // the first two connections (so the pooled conn dies on write or EOF),
        // then answers normally on the replacement connection.
        std::thread::spawn(move || {
            for conn_idx in 0..3 {
                let mut stream = BufReader::new(listener.accept().unwrap());
                while let Ok(Some(line)) = framing::read_line(&mut stream, framing::MAX_LINE) {
                    let (req, len) = framing::parse_header(&line).unwrap();
                    let _ = framing::read_body(&mut stream, len).unwrap();
                    handled_srv.fetch_add(1, Ordering::SeqCst);
                    let reply = json!({"has": req["secret"] == "voyage"});
                    framing::write_frame(stream.get_mut(), &reply, &[]).unwrap();
                    if conn_idx < 2 {
                        // Drop immediately after first reply so the pooled copy is dead.
                        break;
                    }
                }
            }
        });

        let c = connects.clone();
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
                Ok(connector.connect())
            }),
        );

        // Seed two idle connections that the server closes right after replying.
        assert!(client.has("voyage").unwrap());
        assert_eq!(client.idle_count(), 1);
        // Wait briefly so the server drops its half before the next write.
        std::thread::sleep(Duration::from_millis(20));

        // Next call pops the dead pooled connection, drops it, connects fresh
        // once, and succeeds with exactly one server execution for this call.
        let before = handled.load(Ordering::SeqCst);
        assert!(client.has("voyage").unwrap());
        assert_eq!(handled.load(Ordering::SeqCst) - before, 1);
        assert_eq!(connects.load(Ordering::SeqCst), 2);

        // Put a second dead connection in the pool beside a dummy dead one to
        // prove `clear_idle` drops every stale connection on retry.
        let (dead_client, dead_server) = memory::pair();
        drop(dead_server);
        client.put_idle(dead_client);
        assert_eq!(client.idle_count(), 2);
        std::thread::sleep(Duration::from_millis(20));

        assert!(client.has("voyage").unwrap());
        assert_eq!(connects.load(Ordering::SeqCst), 3);
        assert_eq!(
            client.idle_count(),
            1,
            "every stale pooled connection was cleared, leaving only the fresh one"
        );
    }

    #[test]
    fn dead_pooled_connection_eof_after_write_retries_once() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let connects = Arc::new(AtomicUsize::new(0));
        let (listener, connector) = memory::listener();
        std::thread::spawn(move || {
            // Connection 1: answers the first op, then reads the second op's
            // header and closes with zero reply bytes (simulating server exit).
            let mut first = BufReader::new(listener.accept().unwrap());
            let line = framing::read_line(&mut first, framing::MAX_LINE)
                .unwrap()
                .unwrap();
            let (_, len) = framing::parse_header(&line).unwrap();
            let _ = framing::read_body(&mut first, len).unwrap();
            framing::write_frame(first.get_mut(), &json!({"has": true}), &[]).unwrap();
            let _ = framing::read_line(&mut first, framing::MAX_LINE);
            drop(first);

            // Connection 2: serves the retried request cleanly.
            let mut second = BufReader::new(listener.accept().unwrap());
            let line = framing::read_line(&mut second, framing::MAX_LINE)
                .unwrap()
                .unwrap();
            let (_, len) = framing::parse_header(&line).unwrap();
            let _ = framing::read_body(&mut second, len).unwrap();
            framing::write_frame(second.get_mut(), &json!({"has": false}), &[]).unwrap();
        });

        let c = connects.clone();
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
                Ok(connector.connect())
            }),
        );
        assert!(client.has("voyage").unwrap());
        assert_eq!(connects.load(Ordering::SeqCst), 1);

        // Second call writes to the pooled connection, hits 0-byte EOF, retries
        // once on a fresh connection, and gets the reply.
        assert!(!client.has("mineru").unwrap());
        assert_eq!(connects.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn a_write_keyd_may_have_read_is_not_sent_twice() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let connects = Arc::new(AtomicUsize::new(0));
        let (listener, connector) = memory::listener();
        std::thread::spawn(move || {
            // Answers the first op, then reads the second and closes with no
            // reply, as a keyd killed mid-request does.
            let mut first = BufReader::new(listener.accept().unwrap());
            let line = framing::read_line(&mut first, framing::MAX_LINE)
                .unwrap()
                .unwrap();
            let (_, len) = framing::parse_header(&line).unwrap();
            let _ = framing::read_body(&mut first, len).unwrap();
            framing::write_frame(first.get_mut(), &json!({"has": true}), &[]).unwrap();
            let _ = framing::read_line(&mut first, framing::MAX_LINE);
            drop(first);
        });

        let c = connects.clone();
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
                Ok(connector.connect())
            }),
        );
        assert!(client.has("voyage").unwrap());

        let err = client.store("voyage", "pa-x").unwrap_err();
        assert_eq!(
            err,
            KeydError::Broken("the connection closed without a reply".into())
        );
        assert_eq!(connects.load(Ordering::SeqCst), 1);
        assert_eq!(client.idle_count(), 0);
    }

    #[test]
    fn only_reads_and_forwarded_gets_are_repeatable() {
        assert!(repeatable(&json!({"op": "has", "secret": "voyage"})));
        assert!(repeatable(&json!({"op": "forward", "method": "GET"})));
        assert!(!repeatable(&json!({"op": "forward", "method": "POST"})));
        assert!(!repeatable(&json!({"op": "forward"})));
        assert!(!repeatable(&json!({"op": "store"})));
        assert!(!repeatable(&json!({"op": "purge_retired"})));
    }

    #[test]
    fn failure_on_a_fresh_connection_is_not_retried() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let connects = Arc::new(AtomicUsize::new(0));
        let (listener, connector) = memory::listener();
        std::thread::spawn(move || {
            let mut stream = BufReader::new(listener.accept().unwrap());
            let _ = framing::read_line(&mut stream, framing::MAX_LINE);
            // Close without replying.
        });

        let c = connects.clone();
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
                Ok(connector.connect())
            }),
        );
        let err = client.has("voyage").unwrap_err();
        assert_eq!(
            err,
            KeydError::Broken("the connection closed without a reply".into())
        );
        assert_eq!(connects.load(Ordering::SeqCst), 1);
        assert_eq!(client.idle_count(), 0);
    }

    #[test]
    fn timeout_or_partial_reply_on_a_pooled_connection_is_not_retried() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        let connects = Arc::new(AtomicUsize::new(0));
        let (listener, connector) = memory::listener();
        std::thread::spawn(move || {
            // Connection 1: answers once, then sends a truncated body on the second request.
            let mut s1 = BufReader::new(listener.accept().unwrap());
            let _ = framing::read_line(&mut s1, framing::MAX_LINE).unwrap();
            framing::write_frame(s1.get_mut(), &json!({"has": true}), &[]).unwrap();
            let _ = framing::read_line(&mut s1, framing::MAX_LINE).unwrap();
            s1.get_mut()
                .write_all(b"{\"status\":200,\"body_len\":10}\nabc")
                .unwrap();
            drop(s1);

            // Connection 2: answers once, then stalls past timeout on the second request.
            let mut s2 = BufReader::new(listener.accept().unwrap());
            let _ = framing::read_line(&mut s2, framing::MAX_LINE).unwrap();
            framing::write_frame(s2.get_mut(), &json!({"has": true}), &[]).unwrap();
            let _ = framing::read_line(&mut s2, framing::MAX_LINE).unwrap();
            std::thread::sleep(Duration::from_millis(250));
        });

        let c = connects.clone();
        let client = Client::with_connector(
            PathBuf::from("memory"),
            Arc::new(move || {
                c.fetch_add(1, Ordering::SeqCst);
                Ok(connector.connect())
            }),
        );

        assert!(client.has("voyage").unwrap());
        let err = client
            .send("voyage", "POST", "/v1/x", &[], b"", Some(OP_TIMEOUT))
            .unwrap_err();
        assert!(matches!(err, KeydError::Broken(_)), "{err:?}");
        assert_eq!(
            connects.load(Ordering::SeqCst),
            1,
            "truncated body never retries"
        );
        assert_eq!(client.idle_count(), 0);

        assert!(client.has("voyage").unwrap());
        let err = client
            .send(
                "voyage",
                "POST",
                "/v1/x",
                &[],
                b"",
                Some(Duration::from_millis(80)),
            )
            .unwrap_err();
        assert!(matches!(err, KeydError::Broken(_)), "{err:?}");
        assert_eq!(connects.load(Ordering::SeqCst), 2, "timeout never retries");
        assert_eq!(client.idle_count(), 0);
    }
}
