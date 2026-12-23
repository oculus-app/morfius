use super::announcements::author_label;
use std::collections::HashSet;

fn staff() -> HashSet<i64> {
    HashSet::from([10, 11])
}

#[test]
fn staff_keep_their_names() {
    let mut students = Vec::new();
    assert_eq!(
        author_label("Dr Who", Some(10), Some(&staff()), &mut students),
        "Dr Who"
    );
    assert!(students.is_empty());
}

#[test]
fn a_classmate_is_numbered_by_first_sight_and_keeps_the_number() {
    let mut students = Vec::new();
    let roster = staff();
    let label =
        |name, id, students: &mut Vec<i64>| author_label(name, Some(id), Some(&roster), students);
    assert_eq!(label("Ada Lovelace", 1, &mut students), "Student 1");
    assert_eq!(label("Cy Classmate", 2, &mut students), "Student 2");
    assert_eq!(label("Ada Lovelace", 1, &mut students), "Student 1");
}

#[test]
fn an_author_with_no_id_is_a_student_not_staff() {
    let mut students = Vec::new();
    assert_eq!(
        author_label("Ada Lovelace", None, Some(&staff()), &mut students),
        "Student 1"
    );
}

#[test]
fn without_a_staff_roster_the_name_stays() {
    let mut students = Vec::new();
    assert_eq!(
        author_label("Dr Who", Some(10), None, &mut students),
        "Dr Who"
    );
}
