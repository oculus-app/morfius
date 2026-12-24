//! The engine a student chose and the address they confirmed for it, for the
//! parser (MinerU) and the embedder (Voyage): the two that are sent their
//! files and an API key.
//!
//! The record lives in keyd's vault, so the only writer is `engine_url_set`,
//! which keyd serves to the app alone: neither the `oculus` CLI an agent runs
//! nor a file the agent can edit (the database, a settings row) can move it.
//! Readers resolve the engine and its address from it and from nothing else.

use serde_json::{json, Value};

use crate::names;

/// Which engine an address belongs to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Which {
    Parse,
    Embed,
}

impl Which {
    pub fn wire(self) -> &'static str {
        match self {
            Which::Parse => "parse",
            Which::Embed => "embed",
        }
    }

    pub fn from_wire(text: &str) -> Option<Which> {
        match text {
            "parse" => Some(Which::Parse),
            "embed" => Some(Which::Embed),
            _ => None,
        }
    }

    /// The vault entry holding this engine's record.
    pub fn entry(self) -> &'static str {
        match self {
            Which::Parse => names::ENGINE_PARSE,
            Which::Embed => names::ENGINE_EMBED,
        }
    }
}

/// What a student's address field means once it is read: the address kept,
/// and the host the confirmation names.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Address {
    /// The address to use: no trailing slash.
    pub url: String,
    /// `host` or `host:port`, lowercase: what the student confirms.
    pub host: String,
    /// Loopback means this computer: nothing leaves it.
    pub loopback: bool,
}

const SHAPE: &str = "That is not an address — it needs to look like http://127.0.0.1:8000.";

/// Reads `raw` as an engine address. Only `http` and `https`, a host, and
/// nothing a request would carry beyond the host and a path: no sign-in, query
/// or fragment, so what the student confirms is where the request goes.
pub fn review(raw: &str) -> Result<Address, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    let url = url::Url::parse(trimmed).map_err(|_| SHAPE.to_string())?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(SHAPE.to_string());
    }
    let host = url.host_str().unwrap_or_default().to_string();
    let loopback = match url.host() {
        Some(url::Host::Domain(name)) => name == "localhost",
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => {
            ip.is_loopback() || ip.to_ipv4_mapped().is_some_and(|v4| v4.is_loopback())
        }
        None => false,
    };
    Ok(Address {
        url: trimmed.to_string(),
        host: match url.port() {
            Some(port) => format!("{host}:{port}"),
            None => host,
        },
        loopback,
    })
}

/// A stored record: the engine the student chose, and the address they
/// confirmed for it, if they gave one. An address confirmed for one engine is
/// never used for another.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Record {
    pub engine: String,
    /// `None` is the engine's own default address.
    pub url: Option<String>,
}

impl Record {
    pub fn to_wire(&self) -> Value {
        json!({"engine": self.engine, "url": self.url})
    }

    /// A record written before the engine was kept alone has a string `url`
    /// always; a `null` or missing one is no address.
    pub fn from_wire(v: &Value) -> Option<Record> {
        let url = match v.get("url") {
            None | Some(Value::Null) => None,
            Some(Value::String(url)) => Some(url.clone()),
            Some(_) => return None,
        };
        Some(Record {
            engine: v.get("engine")?.as_str()?.to_string(),
            url,
        })
    }
}

/// Whether `engine` is one a record can name.
pub fn is_engine(engine: &str) -> bool {
    matches!(engine, "cloud" | "local")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_is_kept_without_its_trailing_slash_and_names_its_host() {
        let a = review("  https://Proxy.Example.com:8443/v1/  ").unwrap();
        assert_eq!(a.url, "https://Proxy.Example.com:8443/v1");
        assert_eq!(a.host, "proxy.example.com:8443");
        assert!(!a.loopback);
    }

    #[test]
    fn loopback_is_this_computer_only() {
        for url in [
            "http://127.0.0.1:8000",
            "http://localhost:8000",
            "http://127.9.9.9",
            "http://[::1]:8000",
            "http://[::ffff:127.0.0.1]:8000",
        ] {
            assert!(review(url).unwrap().loopback, "{url}");
        }
        for url in [
            "http://localhost.evil.example",
            "http://127.0.0.1.evil.example",
            "http://192.168.1.5:8000",
            "http://10.0.0.2",
            "https://api.voyageai.com/v1",
            "http://0.0.0.0:8000",
        ] {
            assert!(!review(url).unwrap().loopback, "{url}");
        }
    }

    #[test]
    fn what_a_request_would_carry_beyond_a_host_is_refused() {
        for url in [
            "",
            "not a url",
            "ftp://example.com",
            "file:///etc/passwd",
            "https://user:pass@example.com",
            "https://example.com?x=1",
            "https://example.com/#frag",
            "http://",
        ] {
            assert!(review(url).is_err(), "{url:?}");
        }
    }
}
