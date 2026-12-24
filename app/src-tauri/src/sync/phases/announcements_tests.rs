use super::announcements::shown;
use crate::sources::classmates::Roster;
use serde_json::{json, Value};

/// Dr Who (10) and Tess Tutor (11) are staff; Ada Lovelace (1) and Cy
/// Classmate (2) are students; Di Me (4) is the signed-in student.
fn roster(staff_known: bool) -> Roster {
    let mut roster = Roster::new(staff_known);
    for id in [10, 11, 4] {
        roster.keep(id);
    }
    for (id, name) in [(1, "Ada Lovelace"), (2, "Cy Classmate")] {
        roster.add(id, name);
    }
    roster
}

fn announcement(author: Value, title: &str, message: &str) -> Value {
    json!({"title": title, "message": message, "author": author})
}

fn staff() -> Value {
    json!({"id": 10, "display_name": "Dr Who"})
}

#[test]
fn staff_keep_their_names() {
    let mut roster = roster(true);
    let shown = shown(&mut roster, &announcement(staff(), "Hello", "<p>Hi</p>"));
    assert_eq!(shown.author.as_deref(), Some("Dr Who"));
}

/// The author, title and message share one count, and a classmate named twice
/// keeps their number.
#[test]
fn a_classmate_is_numbered_by_first_sight_within_an_announcement() {
    let mut roster = roster(true);
    let author = json!({"id": 2, "display_name": "Cy Classmate"});
    let shown = shown(
        &mut roster,
        &announcement(
            author,
            "Ada Lovelace won",
            "<p>Cy Classmate and Ada Lovelace</p>",
        ),
    );
    assert_eq!(shown.author.as_deref(), Some("Student 1"));
    assert_eq!(shown.title, "Student 2 won");
    assert_eq!(shown.message, "<p>Student 1 and Student 2</p>");
}

/// The list is newest first, so a carried count would rename every older file.
#[test]
fn an_announcement_reads_the_same_whatever_came_before_it() {
    let old = announcement(staff(), "Well done Ada Lovelace", "m");
    let mut alone = roster(true);
    let title = shown(&mut alone, &old).title;
    assert_eq!(title, "Well done Student 1");

    let mut roster = roster(true);
    shown(&mut roster, &announcement(staff(), "Hi Cy Classmate", "m"));
    assert_eq!(shown(&mut roster, &old).title, title);
}

#[test]
fn an_author_with_no_id_is_a_student_not_staff() {
    let mut roster = roster(true);
    let a = announcement(json!({"display_name": "Eve Stranger"}), "t", "m");
    assert_eq!(shown(&mut roster, &a).author.as_deref(), Some("Student 1"));
}

#[test]
fn a_student_who_posts_is_found_by_name_in_later_text() {
    let mut roster = roster(true);
    let author = json!({"id": 7, "display_name": "Eve Newcomer"});
    shown(&mut roster, &announcement(author, "t", "m"));
    let later = announcement(staff(), "t", "<p>Thanks Eve Newcomer</p>");
    assert_eq!(
        shown(&mut roster, &later).message,
        "<p>Thanks Student 1</p>"
    );
}

#[test]
fn without_a_staff_roster_the_author_name_stays() {
    let mut roster = roster(false);
    let shown = shown(&mut roster, &announcement(staff(), "t", "m"));
    assert_eq!(shown.author.as_deref(), Some("Dr Who"));
}

#[test]
fn an_announcement_without_an_author_has_no_from_line() {
    let mut roster = roster(true);
    let a = json!({"title": "t", "message": "m"});
    assert_eq!(shown(&mut roster, &a).author, None);
}

#[test]
fn a_classmate_in_the_title_and_body_is_replaced_and_a_staff_name_is_kept() {
    let mut roster = roster(true);
    let a = announcement(
        staff(),
        "Well done Ada Lovelace",
        r#"<p>Thanks to <b>Cy</b> Classmate, <a href="https://example.com">Ada Lovelace</a> and Tess Tutor.</p>"#,
    );
    let shown = shown(&mut roster, &a);
    assert_eq!(shown.title, "Well done Student 1");
    assert_eq!(
        shown.message,
        r#"<p>Thanks to <b>Student 2</b>, <a href="https://example.com">Student 1</a> and Tess Tutor.</p>"#
    );
}
