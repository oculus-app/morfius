use std::sync::Arc;

use super::*;
use crate::test_support::{write_pdf_sized, Scratch};

#[test]
fn a_panic_inside_hayro_fails_only_its_call() {
    assert_eq!(guarded(|| -> u8 { panic!("malformed") }), Err(Panicked));
    assert_eq!(guarded(|| 7), Ok(7));
}

#[tokio::test]
async fn a_render_thread_has_room_to_recurse_and_survives_a_panic() {
    // ~16 MB of stack: past a default thread's, inside a render thread's.
    fn deep(depth: u32) -> u64 {
        let frame = std::hint::black_box([depth as u8; 1024]);
        if depth == 0 {
            frame[0] as u64
        } else {
            deep(depth - 1) + frame[1] as u64
        }
    }
    assert!(on_render_thread(|| Ok(deep(16_000))).await.is_ok());
    assert_eq!(
        on_render_thread(|| -> Result<(), String> { panic!("malformed") }).await,
        Err("render-failed".to_string())
    );
    assert_eq!(on_render_thread(|| Ok(7)).await, Ok(7));
}

#[test]
fn scale_truncates_to_the_requested_pixels() {
    for side in [612.0f32, 792.0, 595.28, 841.89, 1.0, 13.7] {
        for pixels in [1u32, 13, 97, 300, 1001, 1600, 4096, 8192] {
            let scale = scale_to(side, pixels);
            assert_eq!((side * scale) as u16 as u32, pixels, "{side} -> {pixels}");
        }
    }
}

#[test]
fn open_reports_each_failure_as_its_own_error() {
    let scratch = Scratch::new("pdf-render-open");
    let good = scratch.join("good.pdf");
    write_pdf_sized(&good, 3, 612, 792);
    assert_eq!(page_count(&good), Ok(3));

    let junk = scratch.join("junk.pdf");
    std::fs::write(&junk, b"not a pdf at all").unwrap();
    assert_eq!(page_count(&junk), Err(OpenError::Invalid));

    let empty = scratch.join("empty.pdf");
    write_pdf_sized(&empty, 0, 612, 792);
    assert_eq!(page_count(&empty), Ok(0));

    assert!(matches!(
        page_count(&scratch.join("missing.pdf")),
        Err(OpenError::Read(_))
    ));
}

#[test]
fn the_cache_reopens_a_rewritten_file() {
    let scratch = Scratch::new("pdf-render-cache");
    let path = scratch.join("a.pdf");
    write_pdf_sized(&path, 2, 612, 792);
    let first = open_cached(&path).unwrap();
    assert!(Arc::ptr_eq(&first, &open_cached(&path).unwrap()));

    write_pdf_sized(&path, 5, 612, 792);
    let rewritten = open_cached(&path).unwrap();
    assert_eq!(rewritten.pages().len(), 5);

    forget(&path);
    assert!(!Arc::ptr_eq(&rewritten, &open_cached(&path).unwrap()));
}

#[test]
fn a_render_is_refused_outside_hayros_sizes() {
    let scratch = Scratch::new("pdf-render-size");
    let path = scratch.join("a.pdf");
    write_pdf_sized(&path, 1, 612, 792);
    let pdf = open(&path).unwrap();
    let page = &pdf.pages()[0];
    assert_eq!(render_rgba(page, 0, 10), Err(RenderError::BadSize));
    assert_eq!(
        render_rgba(page, MAX_RENDER_SIDE + 1, 10),
        Err(RenderError::BadSize)
    );
    let rgba = render_rgba(page, 97, 13).unwrap();
    assert_eq!(rgba.len(), 97 * 13 * 4);
}

/// A one-page 200 × 200 PDF from `resources` (the page's `/Resources` body),
/// its `content` stream and extra indirect objects numbered from 5, with a
/// correct cross-reference table.
fn crafted(resources: &str, content: &str, extra: &[Vec<u8>]) -> Vec<u8> {
    let mut objects: Vec<Vec<u8>> = vec![
        b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_vec(),
        format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << {resources} >> /Contents 4 0 R >>"
        )
        .into_bytes(),
        stream("", content.as_bytes()),
    ];
    objects.extend(extra.iter().cloned());
    let mut out = b"%PDF-1.5\n".to_vec();
    let mut offsets = Vec::new();
    for (index, body) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend(format!("{} 0 obj\n", index + 1).as_bytes());
        out.extend(body);
        out.extend(b"\nendobj\n");
    }
    let xref = out.len();
    out.extend(format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).as_bytes());
    for offset in offsets {
        out.extend(format!("{offset:010} 00000 n \n").as_bytes());
    }
    out.extend(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            objects.len() + 1
        )
        .as_bytes(),
    );
    out
}

fn stream(dict: &str, data: &[u8]) -> Vec<u8> {
    let mut out = format!("<< {dict} /Length {} >>\nstream\n", data.len()).into_bytes();
    out.extend(data);
    out.extend(b"\nendstream");
    out
}

/// An image XObject declaring `width` × `height` over `data`.
fn image(width: u32, height: u32, bits: u8, data: &[u8]) -> Vec<u8> {
    stream(
        &format!(
            "/Type /XObject /Subtype /Image /Width {width} /Height {height} /ColorSpace /DeviceRGB /BitsPerComponent {bits}"
        ),
        data,
    )
}

fn refused(bytes: Vec<u8>) -> bool {
    let pdf = parse(bytes).unwrap();
    images::check(&pdf.pages()[0]).is_err()
}

const DRAW: &str = "q 200 0 0 200 0 0 cm /Im0 Do Q";

#[test]
fn an_image_declaring_gigabytes_is_refused_before_hayro_decodes_it() {
    // 40000 × 40000 RGB at one bit a component in 64 bytes: hayro would
    // reserve 4.8 GB for it and, past what the allocator gives, abort the app.
    let payload = crafted(
        "/XObject << /Im0 5 0 R >>",
        DRAW,
        &[image(40_000, 40_000, 1, &[0; 64])],
    );
    assert!(payload.len() < 1_000);
    // The render itself refuses, with nothing decoded.
    let pdf = parse(payload.clone()).unwrap();
    assert_eq!(
        render_rgba(&pdf.pages()[0], 200, 200),
        Err(RenderError::ImageTooLarge)
    );
    assert!(refused(payload));
    let absurd = crafted(
        "/XObject << /Im0 5 0 R >>",
        DRAW,
        &[image(u32::MAX, u32::MAX, 1, &[0; 8])],
    );
    assert!(refused(absurd));
}

#[test]
fn a_small_image_still_renders() {
    // 4 × 4 RGB at eight bits: 48 bytes, painted over the whole page.
    let small = crafted(
        "/XObject << /Im0 5 0 R >>",
        DRAW,
        &[image(4, 4, 8, &[200; 48])],
    );
    assert!(!refused(small.clone()));
    let pdf = parse(small).unwrap();
    assert!(render_rgba(&pdf.pages()[0], 20, 20).is_ok());
    // At the limit: 8192 × 8192 is allowed, one more row is not.
    let at = images::MAX_IMAGE_PIXELS as u32 / 8192;
    let edge = |rows| {
        crafted(
            "/XObject << /Im0 5 0 R >>",
            DRAW,
            &[image(8192, rows, 8, &[0])],
        )
    };
    let pdf = parse(edge(at)).unwrap();
    assert!(images::check(&pdf.pages()[0]).is_ok());
    let pdf = parse(edge(at + 1)).unwrap();
    assert!(images::check(&pdf.pages()[0]).is_err());
}

#[test]
fn every_way_a_page_reaches_an_image_is_read() {
    let big = image(40_000, 40_000, 1, &[0; 8]);

    // An inline image in the page's own content.
    let inline = "q 200 0 0 200 0 0 cm BI /W 40000 /H 40000 /CS /RGB /BPC 1 ID \0\0\0\0 EI Q";
    assert!(refused(crafted("", inline, &[])));

    // A form that draws it, a form inside that form, and a form that draws
    // itself (which must end, not loop).
    let form = |resources: &str, body: &str| {
        stream(
            &format!(
                "/Type /XObject /Subtype /Form /BBox [0 0 200 200] /Resources << {resources} >>"
            ),
            body.as_bytes(),
        )
    };
    let nested = [form("/XObject << /Im0 7 0 R >>", "/Im0 Do"), big.clone()];
    assert!(refused(crafted(
        "/XObject << /Im0 5 0 R >>",
        "/Im0 Do",
        &[nested[0].clone(), nested[1].clone(), nested[1].clone()]
    )));
    let looping = form("/XObject << /Im0 5 0 R >>", "/Im0 Do");
    assert!(!refused(crafted(
        "/XObject << /Im0 5 0 R >>",
        "/Im0 Do",
        &[looping]
    )));

    // An inline image in a form, a soft mask on an image, a mask group in a
    // graphics state, a tiling pattern and a Type 3 glyph.
    assert!(refused(crafted(
        "/XObject << /Im0 5 0 R >>",
        "/Im0 Do",
        &[form("", inline)]
    )));
    let masked = stream(
        "/Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask 6 0 R",
        &[0; 12],
    );
    assert!(refused(crafted(
        "/XObject << /Im0 5 0 R >>",
        DRAW,
        &[masked, big.clone()]
    )));
    assert!(refused(crafted(
        "/ExtGState << /G0 << /SMask << /S /Alpha /G 5 0 R >> >> >>",
        "/G0 gs",
        &[form("/XObject << /Im0 6 0 R >>", "/Im0 Do"), big.clone()]
    )));
    let tile = stream(
        "/PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 10 10] /XStep 10 /YStep 10 /Resources << /XObject << /Im0 6 0 R >> >>",
        b"/Im0 Do",
    );
    assert!(refused(crafted(
        "/Pattern << /P0 5 0 R >>",
        "/Pattern cs /P0 scn 0 0 200 200 re f",
        &[tile, big.clone()]
    )));
    let glyph = stream(
        "",
        b"1000 0 d0 BI /W 40000 /H 40000 /IM true /BPC 1 ID \0\0\0\0 EI",
    );
    assert!(refused(crafted(
        "/Font << /F0 << /Type /Font /Subtype /Type3 /FontBBox [0 0 1000 1000] /FontMatrix [0.001 0 0 0.001 0 0] /CharProcs << /a 5 0 R >> /Encoding << /Type /Encoding /Differences [97 /a] >> /FirstChar 97 /LastChar 97 /Widths [1000] >> >>",
        "BT /F0 12 Tf (a) Tj ET",
        &[glyph]
    )));
}

#[test]
fn many_large_images_together_are_refused_too() {
    // Each image is under the single-image limit; together they pass what one
    // page may declare (4 × 64M = 256M is allowed, 5 is not).
    let side = 8192;
    let rows = images::MAX_IMAGE_PIXELS as u32 / side;
    let page_of = |count: u32| {
        let names = (0..count)
            .map(|n| format!("/I{n} {} 0 R", 5 + n))
            .collect::<Vec<_>>()
            .join(" ");
        let draws = (0..count)
            .map(|n| format!("/I{n} Do"))
            .collect::<Vec<_>>()
            .join(" ");
        let objects: Vec<Vec<u8>> = (0..count).map(|_| image(side, rows, 8, &[0])).collect();
        crafted(&format!("/XObject << {names} >>"), &draws, &objects)
    };
    assert!(!refused(page_of(4)));
    assert!(refused(page_of(5)));
}
