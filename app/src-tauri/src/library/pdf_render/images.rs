//! Refuses a page whose images would decode past what the process can hold,
//! before hayro decodes anything.
//!
//! hayro sizes an image's sample buffer from the `/Width` and `/Height` the
//! PDF declares (`Vec::with_capacity(width * height * components)`), not from
//! the bytes it has, so a 700-byte file can ask for gigabytes. A failed
//! allocation aborts the process, which `catch_unwind` cannot stop, and the
//! render budget only counts output pixels. So every image a page can reach is
//! read here first — XObjects, their soft masks, forms, tiling patterns,
//! soft-mask groups, Type 3 glyphs and inline images — and the page is refused
//! when one declares too many pixels, or the images together do.

use std::collections::HashSet;

use hayro::hayro_syntax::content::ops::TypedInstruction;
use hayro::hayro_syntax::content::TypedIter;
use hayro::hayro_syntax::object::dict::keys::{
    CHAR_PROCS, G, H, HEIGHT, MASK, RESOURCES, SMASK, SUBTYPE, W, WIDTH,
};
use hayro::hayro_syntax::object::{Dict, Name, ObjectIdentifier, Stream};
use hayro::hayro_syntax::page::{Page, Resources};

/// Pixels one image may declare: 8192 × 8192. A 600-DPI A4 scan is 35M, and
/// decoding one at this size takes a few hundred MB.
pub const MAX_IMAGE_PIXELS: u64 = 64 << 20;

/// Pixels all of a page's images may declare together, each counted once.
pub const MAX_PAGE_IMAGE_PIXELS: u64 = 256 << 20;

/// Distinct streams read before a page counts as too tangled to check, and the
/// deepest form-in-form nesting followed.
const MAX_STREAMS: usize = 10_000;
const MAX_DEPTH: usize = 24;

/// A page the images of which cannot be decoded safely.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Refused;

/// Whether every image `page` can draw is small enough to decode. `Err` means
/// refuse the page: render nothing.
pub fn check(page: &Page<'_>) -> Result<(), Refused> {
    let mut scan = Scan::default();
    scan.resources(page.resources(), 0)?;
    if let Some(content) = page.page_stream() {
        scan.operations(content)?;
    }
    Ok(())
}

#[derive(Default)]
struct Scan {
    seen: HashSet<ObjectIdentifier>,
    pixels: u64,
}

impl Scan {
    fn resources(&mut self, resources: &Resources<'_>, depth: usize) -> Result<(), Refused> {
        if depth > MAX_DEPTH {
            return Err(Refused);
        }
        for name in resources.x_objects.keys() {
            if let Some(stream) = resources.x_objects.get::<Stream<'_>>(&name) {
                self.x_object(&stream, depth)?;
            }
        }
        for name in resources.patterns.keys() {
            if let Some(stream) = resources.patterns.get::<Stream<'_>>(&name) {
                self.content(&stream, depth)?;
            }
        }
        for name in resources.ext_g_states.keys() {
            let group = resources
                .ext_g_states
                .get::<Dict<'_>>(&name)
                .and_then(|state| state.get::<Dict<'_>>(SMASK))
                .and_then(|mask| mask.get::<Stream<'_>>(G));
            if let Some(stream) = group {
                self.content(&stream, depth)?;
            }
        }
        for name in resources.fonts.keys() {
            let procs = resources
                .fonts
                .get::<Dict<'_>>(&name)
                .and_then(|font| font.get::<Dict<'_>>(CHAR_PROCS));
            let Some(procs) = procs else { continue };
            for glyph in procs.keys() {
                if let Some(stream) = procs.get::<Stream<'_>>(&glyph) {
                    self.content(&stream, depth)?;
                }
            }
        }
        Ok(())
    }

    /// An XObject: an image is measured, a form is read like a page.
    fn x_object(&mut self, stream: &Stream<'_>, depth: usize) -> Result<(), Refused> {
        let subtype = stream.dict().get::<Name<'_>>(SUBTYPE);
        match subtype.as_ref().map(|name| name.as_ref()) {
            Some(b"Image") => {
                self.image(stream)?;
                for key in [SMASK, MASK] {
                    if let Some(mask) = stream.dict().get::<Stream<'_>>(key) {
                        self.image(&mask)?;
                    }
                }
                Ok(())
            }
            _ => self.content(stream, depth),
        }
    }

    /// A stream of operators with resources of its own: a form, a pattern
    /// cell, a soft-mask group or a Type 3 glyph.
    fn content(&mut self, stream: &Stream<'_>, depth: usize) -> Result<(), Refused> {
        if !self.visit(stream)? {
            return Ok(());
        }
        if let Some(dict) = stream.dict().get::<Dict<'_>>(RESOURCES) {
            self.resources(&Resources::new(dict), depth + 1)?;
        }
        match stream.decoded() {
            Ok(data) => self.operations(&data),
            // hayro cannot read it either, so it draws nothing from it.
            Err(_) => Ok(()),
        }
    }

    /// Inline images in a content stream.
    fn operations(&mut self, data: &[u8]) -> Result<(), Refused> {
        let mut operations = TypedIter::new(data);
        while let Some(operation) = operations.next() {
            if let TypedInstruction::InlineImage(image) = operation {
                self.declared(image.0)?;
            }
        }
        Ok(())
    }

    fn image(&mut self, stream: &Stream<'_>) -> Result<(), Refused> {
        if !self.visit(stream)? {
            return Ok(());
        }
        self.declared(stream)
    }

    /// Counts the pixels `stream` declares against both caps.
    fn declared(&mut self, stream: &Stream<'_>) -> Result<(), Refused> {
        let dict = stream.dict();
        let side = |long: &'static [u8], short: &'static [u8]| {
            dict.get::<u32>(long)
                .or_else(|| dict.get::<u32>(short))
                .map_or(0, u64::from)
        };
        let pixels = side(WIDTH, W).saturating_mul(side(HEIGHT, H));
        self.pixels = self.pixels.saturating_add(pixels);
        if pixels > MAX_IMAGE_PIXELS || self.pixels > MAX_PAGE_IMAGE_PIXELS {
            return Err(Refused);
        }
        Ok(())
    }

    /// True the first time `stream` is seen. A page with more streams than
    /// [`MAX_STREAMS`] is refused, not followed part way.
    fn visit(&mut self, stream: &Stream<'_>) -> Result<bool, Refused> {
        if self.seen.len() >= MAX_STREAMS {
            return Err(Refused);
        }
        Ok(self.seen.insert(stream.obj_id()))
    }
}
