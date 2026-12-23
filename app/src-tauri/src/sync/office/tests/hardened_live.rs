//! A document that links to what is outside it, converted by the LibreOffice
//! on this machine: under the hardened profile its picture at a `file://` path
//! is not drawn into the PDF, and under a stock profile it is, so the fixture
//! shows the difference. Run with
//! `cargo test -p oculus-core --lib hardened_profile -- --ignored --nocapture`.

use std::io::Write;
use std::path::Path;

use super::super::convert::{convert, in_turn};
use super::super::find::soffice;
use crate::test_support::Scratch;

/// A Word document with a paragraph and a picture linked (not embedded) at
/// `target`.
fn docx_linking(target: &str) -> Vec<u8> {
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let options = zip::write::SimpleFileOptions::default();
    let document = r#"<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:r><w:t>Hardened text</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1800000" cy="1800000"/><wp:docPr id="1" name="p"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="p"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:link="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1800000" cy="1800000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>"#;
    let rels = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="{target}" TargetMode="External"/></Relationships>"#
    );
    for (name, body) in [
        (
            "[Content_Types].xml",
            r#"<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>"#.to_string(),
        ),
        (
            "_rels/.rels",
            r#"<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>"#.to_string(),
        ),
        ("word/_rels/document.xml.rels", rels.clone()),
        ("word/document.xml", document.to_string()),
    ] {
        zip.start_file(name, options).unwrap();
        zip.write_all(body.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

fn marker_png(path: &Path) {
    image::RgbImage::from_pixel(64, 64, image::Rgb([255, 0, 0]))
        .save(path)
        .unwrap();
}

fn has_image(pdf: &[u8]) -> bool {
    let doc = lopdf::Document::load_mem(pdf).unwrap();
    doc.objects.values().any(|o| {
        o.as_stream()
            .ok()
            .and_then(|s| s.dict.get(b"Subtype").ok())
            .and_then(|s| s.as_name().ok())
            == Some(b"Image".as_slice())
    })
}

/// The same document under LibreOffice's own default profile.
fn stock(soffice: &Path, docx: &[u8], dir: &Path) -> Vec<u8> {
    let input = dir.join("stock.docx");
    std::fs::write(&input, docx).unwrap();
    let profile = url::Url::from_file_path(dir.join("stock-profile")).unwrap();
    let ran = std::process::Command::new(soffice)
        .arg(format!("-env:UserInstallation={profile}"))
        .args([
            "--headless",
            "--norestore",
            "--convert-to",
            "pdf",
            "--outdir",
        ])
        .arg(dir)
        .arg(&input)
        .output()
        .unwrap();
    assert!(ran.status.success());
    std::fs::read(dir.join("stock.pdf")).unwrap()
}

#[test]
#[ignore = "runs this machine's LibreOffice"]
fn a_hardened_profile_does_not_draw_a_linked_local_file() {
    let Some(soffice) = soffice() else {
        println!("no LibreOffice here");
        return;
    };
    let dir = Scratch::new("office-hardened-live");
    let marker = dir.join("marker.png");
    marker_png(&marker);
    let docx = docx_linking(url::Url::from_file_path(&marker).unwrap().as_str());

    let open = stock(&soffice, &docx, &dir);
    assert!(
        has_image(&open),
        "the fixture's linked picture is not drawn by a stock profile"
    );

    let pdf = in_turn(|| convert(&soffice, &docx, "docx")).unwrap();
    assert!(pdf.starts_with(b"%PDF"));
    assert!(
        !has_image(&pdf),
        "the hardened profile drew a local file into the PDF"
    );
    // The text still converts.
    assert_eq!(
        lopdf::Document::load_mem(&pdf).unwrap().get_pages().len(),
        1
    );
}
