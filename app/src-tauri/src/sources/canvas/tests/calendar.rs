use super::{answer, rig, EXPIRED_SAYS};

#[test]
fn a_calendar_fetch_does_not_turn_a_dead_session_into_an_empty_calendar() {
    let r = rig(|_, _| answer(401, &[], b"{}"));
    let err = crate::sources::calendar::fetch(&r.canvas, 1).unwrap_err();
    assert!(err.contains(EXPIRED_SAYS), "{err}");
}
