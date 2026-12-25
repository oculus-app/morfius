//! The line that goes with transcript text handed to a chat agent: where it
//! is from and that conditions may apply. Echo360's captions are the
//! institution's recording of its lecture, whose copyright notice
//! `echo360::timeline` keeps in the saved file (docs/sync.md).

/// The line for one recording: `oculus lecture read`, and each hit's
/// `source`.
pub fn recording_notice(code: Option<&str>, title: &str, date: &str) -> String {
    let course = code.map(|c| format!("{c}, ")).unwrap_or_default();
    format!(
        "Source: Echo360 lecture recording \"{title}\" ({course}{}); its transcript may be \
         subject to copyright conditions.",
        date.get(..10).unwrap_or(date)
    )
}

/// The line for hits across recordings of `courses` (codes, any order, a
/// course twice): printed once under a list of them.
pub fn courses_notice<'a>(courses: impl IntoIterator<Item = &'a str>) -> String {
    let mut codes: Vec<&str> = courses.into_iter().filter(|c| !c.is_empty()).collect();
    codes.sort_unstable();
    codes.dedup();
    let of = if codes.is_empty() {
        String::new()
    } else {
        format!(" of {}", codes.join(", "))
    };
    format!(
        "Source: transcripts of Echo360 lecture recordings{of}; the text may be subject to \
         copyright conditions."
    )
}
