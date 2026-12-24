//! A document that links to what is outside it, converted by the LibreOffice
//! on this machine: under the hardened profile its picture at a `file://` path
//! is not drawn into the PDF, and under a stock profile it is, so the fixture
//! shows the difference; an equation and a chart, embedded objects to
//! LibreOffice, are drawn all the same. Run with
//! `cargo test -p oculus-core --lib hardened_profile -- --ignored --nocapture`.

use std::io::Write;
use std::path::Path;

use super::super::convert::{convert, in_turn};
use super::super::find::soffice;
use crate::test_support::Scratch;

const WORD: &str = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DRAWING: &str = "http://schemas.openxmlformats.org/drawingml/2006/main";
const RELS: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/// An inline drawing whose graphic is `body`, of the type `uri` names.
fn inline(uri: &str, body: &str) -> String {
    format!(
        r#"<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1800000" cy="1800000"/><wp:docPr id="1" name="p"/><a:graphic><a:graphicData uri="{uri}">{body}</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>"#
    )
}

/// A Word document whose body is a line of text and `body`. `rel` is its one
/// relationship, `rId2`; `parts` are further files, all chart parts.
fn docx(body: &str, rel: &str, parts: &[(&str, &str)]) -> Vec<u8> {
    let xml = r#"<?xml version="1.0" encoding="UTF-8"?>"#;
    let package = "http://schemas.openxmlformats.org/package/2006";
    let office = "application/vnd.openxmlformats-officedocument";
    let charts: String = parts
        .iter()
        .map(|(name, _)| {
            format!(r#"<Override PartName="/{name}" ContentType="{office}.drawingml.chart+xml"/>"#)
        })
        .collect();
    let types = format!(
        r#"{xml}<Types xmlns="{package}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="{office}.wordprocessingml.document.main+xml"/>{charts}</Types>"#
    );
    let root = format!(
        r#"{xml}<Relationships xmlns="{package}/relationships"><Relationship Id="rId1" Type="{RELS}/officeDocument" Target="word/document.xml"/></Relationships>"#
    );
    let rels =
        format!(r#"{xml}<Relationships xmlns="{package}/relationships">{rel}</Relationships>"#);
    let document = format!(
        r#"{xml}<w:document xmlns:w="{WORD}" xmlns:r="{RELS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="{DRAWING}" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body><w:p><w:r><w:t>Hardened text</w:t></w:r></w:p>{body}<w:sectPr/></w:body></w:document>"#
    );
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    let options = zip::write::SimpleFileOptions::default();
    for (name, body) in [
        ("[Content_Types].xml", types.as_str()),
        ("_rels/.rels", &root),
        ("word/_rels/document.xml.rels", &rels),
        ("word/document.xml", &document),
    ]
    .into_iter()
    .chain(parts.iter().copied())
    {
        zip.start_file(name, options).unwrap();
        zip.write_all(body.as_bytes()).unwrap();
    }
    zip.finish().unwrap().into_inner()
}

/// A picture linked (not embedded) at `target`.
fn docx_linking(target: &str) -> Vec<u8> {
    let picture = "http://schemas.openxmlformats.org/drawingml/2006/picture";
    let body = inline(
        picture,
        &format!(
            r#"<pic:pic xmlns:pic="{picture}"><pic:nvPicPr><pic:cNvPr id="1" name="p"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:link="rId2"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1800000" cy="1800000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>"#
        ),
    );
    let rel = format!(
        r#"<Relationship Id="rId2" Type="{RELS}/image" Target="{target}" TargetMode="External"/>"#
    );
    docx(&body, &rel, &[])
}

/// An equation (`EQN=7`) and a bar chart titled `Rainfall`.
fn docx_with_an_equation_and_a_chart() -> Vec<u8> {
    let chart = "http://schemas.openxmlformats.org/drawingml/2006/chart";
    let body = format!(
        "<w:p><m:oMath><m:r><m:t>EQN=7</m:t></m:r></m:oMath></w:p>{}",
        inline(
            chart,
            &format!(r#"<c:chart xmlns:c="{chart}" r:id="rId2"/>"#)
        )
    );
    let rel =
        format!(r#"<Relationship Id="rId2" Type="{RELS}/chart" Target="charts/chart1.xml"/>"#);
    let part = format!(
        r#"<?xml version="1.0" encoding="UTF-8"?><c:chartSpace xmlns:c="{chart}" xmlns:a="{DRAWING}"><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:t>Rainfall</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:ser><c:idx val="0"/><c:order val="0"/><c:val><c:numLit><c:ptCount val="2"/><c:pt idx="0"><c:v>3</c:v></c:pt><c:pt idx="1"><c:v>5</c:v></c:pt></c:numLit></c:val></c:ser><c:axId val="1"/><c:axId val="2"/></c:barChart><c:catAx><c:axId val="1"/><c:scaling/><c:axPos val="b"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling/><c:axPos val="l"/><c:crossAx val="1"/></c:valAx></c:plotArea></c:chart></c:chartSpace>"#
    );
    docx(&body, &rel, &[("word/charts/chart1.xml", &part)])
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

#[test]
#[ignore = "runs this machine's LibreOffice"]
fn a_hardened_profile_keeps_equations_and_charts() {
    let Some(soffice) = soffice() else {
        println!("no LibreOffice here");
        return;
    };
    let docx = docx_with_an_equation_and_a_chart();
    let pdf = in_turn(|| convert(&soffice, &docx, "docx")).unwrap();
    // Without spaces: LibreOffice places each run of an equation on its own.
    let text: String = crate::library::pdf_view::first_page_text(pdf)
        .split_whitespace()
        .collect();
    for part in ["Hardenedtext", "EQN=7", "Rainfall"] {
        assert!(text.contains(part), "no {part} in {text:?}");
    }
}
