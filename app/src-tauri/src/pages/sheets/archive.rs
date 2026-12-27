//! The check a zipped workbook (xlsx, xlsm, xlsb, ods) passes before
//! calamine opens it: every entry is inflated into a sink and counted, so the
//! sizes are what the zip really holds, not what its headers claim. Read with
//! the zip version calamine reads with, so both see the same entries.

use std::io::{Cursor, Read};

use calamine_zip::ZipArchive;

/// Unpacked in all; the Ed workspace limit, far past a sheet of 2M cells.
pub(super) const MAX_UNPACKED_BYTES: u64 = 256 * 1024 * 1024;

/// Entries of every kind.
pub(super) const MAX_ENTRIES: usize = 10_000;

/// Sheet XML deflates 5–50×; deflate itself stops near 1000×.
const MAX_RATIO: u64 = 200;

/// A small entry of repeated bytes can pass [`MAX_RATIO`] honestly.
const RATIO_FROM_BYTES: u64 = 16 * 1024 * 1024;

/// Refuses a workbook that unpacks past the limits, with a sentence for the
/// log. Bytes that are no zip (xls) pass: there is nothing to inflate.
pub(super) fn check(bytes: &[u8]) -> Result<(), String> {
    let Ok(mut archive) = ZipArchive::new(Cursor::new(bytes)) else {
        return Ok(());
    };
    if archive.len() > MAX_ENTRIES {
        return Err(format!(
            "the workbook has {} files in it, past the {MAX_ENTRIES}-file limit",
            archive.len()
        ));
    }
    let mut unpacked = 0u64;
    for index in 0..archive.len() {
        let entry = archive
            .by_index(index)
            .map_err(|e| format!("unreadable zip entry: {e}"))?;
        let name = entry.name().to_string();
        let packed = entry.compressed_size();
        let left = MAX_UNPACKED_BYTES - unpacked;
        let held = std::io::copy(&mut entry.take(left + 1), &mut std::io::sink())
            .map_err(|e| format!("{name}: unreadable in the zip: {e}"))?;
        if held > left {
            return Err(format!(
                "the workbook is over {} MB unpacked, past the limit",
                MAX_UNPACKED_BYTES / (1024 * 1024)
            ));
        }
        if held > RATIO_FROM_BYTES && held / packed.max(1) > MAX_RATIO {
            return Err(format!(
                "{name} unpacks to over {MAX_RATIO} times its size, past the limit"
            ));
        }
        unpacked += held;
    }
    Ok(())
}
