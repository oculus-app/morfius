use super::{scrub_fragment, Roster};

/// Ada Lovelace (1) and Cy Classmate (3) are classmates, Bo Tutor (2) is staff
/// and Di Me (4) is the student; "Madonna" is one word.
fn roster() -> Roster {
    let mut roster = Roster::new(true);
    roster.keep(2);
    roster.keep(4);
    roster.add(1, "Ada Lovelace");
    roster.add(3, "Cy Classmate");
    roster.add(2, "Bo Tutor");
    roster.add(4, "Di Me");
    roster.add(5, "Madonna");
    roster
}

fn html(input: &str) -> String {
    scrub_fragment(&mut roster(), input)
}

#[test]
fn a_name_in_plain_text_is_replaced_in_any_case_and_spacing() {
    let mut roster = roster();
    assert_eq!(
        roster.scrub("thanks ada  LOVELACE, and Cy Classmate!"),
        "thanks Student 1, and Student 2!"
    );
}

#[test]
fn staff_the_student_first_names_and_one_word_names_stay() {
    let mut roster = roster();
    let text = "Bo Tutor, Di Me, Ada, Cy and Madonna";
    assert_eq!(roster.scrub(text), text);
}

#[test]
fn a_name_inside_a_longer_word_is_left_alone() {
    let mut roster = roster();
    let text = "Ada Lovelaces and xAda Lovelace";
    assert_eq!(roster.scrub(text), text);
}

#[test]
fn link_text_is_scrubbed_and_the_link_stays() {
    let out = html(r#"<p>See <a href="https://example.com/p">Ada Lovelace</a>.</p>"#);
    assert_eq!(
        out,
        r#"<p>See <a href="https://example.com/p">Student 1</a>.</p>"#
    );
}

#[test]
fn a_name_split_across_a_link_is_one_name() {
    let out = html(r#"<p>Hi <a href="https://example.com/p">Ada</a> Lovelace!</p>"#);
    assert_eq!(
        out,
        r#"<p>Hi <a href="https://example.com/p">Student 1</a>!</p>"#
    );
}

#[test]
fn a_name_split_by_bold_or_two_links_or_a_line_break_is_one_name() {
    assert_eq!(html("<p>Ada <b>Lovelace</b></p>"), "<p>Student 1</p>");
    // The label takes the first piece's link; the emptied second link goes.
    assert_eq!(
        html(r#"<p><a href="u">Ada</a> <a href="v">Lovelace</a> hi</p>"#),
        r#"<p><a href="u">Student 1</a> hi</p>"#
    );
    assert_eq!(html("<p>Cy<br>Classmate</p>"), "<p>Student 1<br></p>");
}

#[test]
fn a_name_is_not_joined_across_blocks() {
    let text = "<p>Ada</p><p>Lovelace</p>";
    assert_eq!(html(text), text);
}

#[test]
fn a_mention_of_a_classmate_becomes_a_label_and_staff_stay() {
    assert_eq!(
        html(
            r#"<p>cc <span class="mention" data-mention="3">@cy</span>, <a class="mention" data-mention="2" href="/courses/1/users/2">@Bo</a></p>"#
        ),
        r#"<p>cc Student 1, <a class="mention" data-mention="2" href="/courses/1/users/2">@Bo</a></p>"#
    );
}

#[test]
fn a_link_to_a_users_page_is_a_mention() {
    assert_eq!(
        html(r#"<p><a href="https://canvas.example/courses/9/users/1">someone</a></p>"#),
        "<p>Student 1</p>"
    );
}

#[test]
fn a_mention_of_an_unlisted_user_is_a_classmate_only_when_the_staff_are_all_known() {
    let mention = r#"<p><span class="mention" data-mention="99">@x</span></p>"#;
    assert_eq!(html(mention), "<p>Student 1</p>");
    let mut open = Roster::new(false);
    open.keep(2);
    assert_eq!(scrub_fragment(&mut open, mention), mention);
}

#[test]
fn text_naming_no_one_comes_back_as_it_was() {
    let text = "<p>Ada &amp; <em>friends</em></p>";
    assert_eq!(html(text), text);
}

#[test]
fn the_same_person_keeps_their_number_across_names_and_mentions() {
    let mut roster = roster();
    assert_eq!(
        scrub_fragment(
            &mut roster,
            r#"<p>Cy Classmate, Ada Lovelace, <span data-mention="3">@c</span> and ada lovelace</p>"#
        ),
        "<p>Student 1, Student 2, Student 1 and Student 2</p>"
    );
}
