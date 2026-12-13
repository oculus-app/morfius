//! Finding the provider CLIs from inside a GUI app.
//!
//! A Dock-launched app inherits launchd's PATH (`/usr/bin`, `/bin`), so
//! `~/.local/bin/claude` or `/opt/homebrew/bin/codex` would not resolve. So:
//! an explicit override, PATH, the installers' usual dirs, then a login shell.
//! Results are cached for the process. Windows searches executable extensions
//! and skips the login shell; supported npm shims run through node directly.

mod env;
mod health;
mod locate;
mod morfius_bin;
#[cfg(test)]
mod tests;

pub use env::child_env;
pub use health::{forget_health, health, BridgeHealth};
pub use locate::{binary, forget, tool};
pub use morfius_bin::morfius_cli;

use crate::harness::event::Provider;

/// The env var that points discovery at a build somewhere unusual.
pub fn override_env(provider: Provider) -> &'static str {
    match provider {
        Provider::Claude => "MORFIUS_CLAUDE_BIN",
        Provider::Codex => "MORFIUS_CODEX_BIN",
        Provider::Opencode => "MORFIUS_OPENCODE_BIN",
        Provider::Antigravity => "MORFIUS_ANTIGRAVITY_BIN",
    }
}

fn binary_name(provider: Provider) -> &'static str {
    match provider {
        Provider::Claude => "claude",
        Provider::Codex => "codex",
        Provider::Opencode => "opencode",
        // The one place Antigravity's binary name is written.
        Provider::Antigravity => "agy",
    }
}

/// Every provider, in the order Settings lists them. A provider missing here
/// is a bridge nobody can find.
pub const PROVIDERS: [Provider; 4] = [
    Provider::Claude,
    Provider::Codex,
    Provider::Opencode,
    Provider::Antigravity,
];
