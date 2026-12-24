use std::path::Path;

use super::transport::{self, Streamed};
use super::{Canvas, CanvasError};
use crate::runtime::stream::{copy_to_file, percent};

impl Canvas {
    /// Stream a GET into `dest` without holding the body in memory, for files
    /// too large to buffer. A Canvas URL goes through oculus-keyd, which
    /// attaches the cookie; the signed file host a Canvas download redirects
    /// to is fetched directly and never sees it. Each read is bounded by a
    /// timeout, not the whole transfer. Progress is whole percents;
    /// `cancelled` is polled per chunk.
    pub fn download_to(
        &self,
        url_or_path: &str,
        dest: &Path,
        on_progress: &dyn Fn(u8),
        cancelled: &dyn Fn() -> bool,
    ) -> Result<u64, String> {
        self.download_capped(url_or_path, dest, u64::MAX, on_progress, cancelled)
    }

    /// [`download_to`](Self::download_to) for a host that is not trusted with
    /// the size of what it sends: a body past `max` bytes, announced or not,
    /// stops the copy and is refused. The caller removes `dest` on failure.
    pub fn download_capped(
        &self,
        url_or_path: &str,
        dest: &Path,
        max: u64,
        on_progress: &dyn Fn(u8),
        cancelled: &dyn Fn() -> bool,
    ) -> Result<u64, String> {
        let too_big = || format!("the download is over {} MB", max / (1024 * 1024));
        let resp = self
            .open_stream(url_or_path, cancelled)
            .map_err(|e| match e {
                CanvasError::Unreachable(why) => format!("download failed: {why}"),
                other => other.to_string(),
            })?;
        if !(200..300).contains(&resp.status) {
            return Err(format!("download HTTP {}", resp.status));
        }
        // A login page where a file should be means the session lapsed.
        if resp
            .header("content-type")
            .is_some_and(|t| t.contains("text/html"))
        {
            return Err("got HTML instead of the file — session or URL problem".to_string());
        }
        let total = resp
            .header("content-length")
            .and_then(|s| s.trim().parse::<u64>().ok());
        if total.is_some_and(|t| t > max) {
            return Err(too_big());
        }

        let last_pct = std::cell::Cell::new(u8::MAX);
        let mut body = std::io::Read::take(resp.body, max.saturating_add(1));
        let done = copy_to_file(
            &mut body,
            dest,
            total,
            &|done| {
                if let Some(total) = total.filter(|&t| t > 0) {
                    let pct = percent(done, total);
                    if pct != last_pct.replace(pct) {
                        on_progress(pct);
                    }
                }
            },
            cancelled,
        )?;
        if done > max {
            return Err(too_big());
        }
        Ok(done)
    }

    /// The final response of the redirect chain from `url_or_path`, its body
    /// unread.
    fn open_stream(
        &self,
        url_or_path: &str,
        cancelled: &dyn Fn() -> bool,
    ) -> Result<Streamed, CanvasError> {
        let mut url = self.resolve(url_or_path)?;
        for followed in 0.. {
            let resp = if self.is_canvas(&url) {
                self.hop_stream(&url, cancelled)?
            } else {
                transport::direct_stream(&self.file_hosts, &url)?
            };
            let Some(next) = transport::redirect(resp.status, resp.header("location"), &url)?
            else {
                return Ok(resp);
            };
            drop(resp);
            if followed == transport::MAX_REDIRECTS {
                return Err(CanvasError::Failed(format!(
                    "the download redirected more than {} times",
                    transport::MAX_REDIRECTS
                )));
            }
            url = next;
        }
        unreachable!("the loop returns")
    }
}
