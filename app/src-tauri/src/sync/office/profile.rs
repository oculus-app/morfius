//! The LibreOffice profile every conversion runs with. The documents come
//! from other people (a course's files, a student's upload), and a stock
//! profile lets one pull in what it names: a linked picture at a `file://`
//! path is drawn into the PDF, and a URL it names is fetched. The profile is
//! written fresh into each scratch directory, before `soffice` starts, so
//! nothing a document or an earlier run changed carries over.

use std::path::Path;

/// `registrymodifications.xcu`: each `<item>` is one setting, as LibreOffice's
/// own Options dialog would write it.
///
/// - macros and active content (OLE, DDE) off, whatever the document claims;
/// - links updated never when a document opens (Writer, Calc);
/// - no link whose document is not in a trusted location is followed, which
///   is what stops a linked picture from reading a local file;
/// - every HTTP and HTTPS request goes to a proxy on a closed port (`9`,
///   the discard service), so a URL in a document, or a linked picture, has
///   nowhere to be fetched from.
const SETTINGS: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableOLEAutomation" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetProxyType" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPProxyName" oor:op="fuse"><value>127.0.0.1</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPProxyPort" oor:op="fuse"><value>9</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPSProxyName" oor:op="fuse"><value>127.0.0.1</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetHTTPSProxyPort" oor:op="fuse"><value>9</value></prop></item>
<item oor:path="/org.openoffice.Inet/Settings"><prop oor:name="ooInetNoProxy" oor:op="fuse"><value></value></prop></item>
</oor:items>
"#;

/// A new profile at `profile` (LibreOffice's `UserInstallation`) holding
/// [`SETTINGS`]. An error means no conversion runs: a document is never
/// opened under a profile that is not the hardened one.
pub(super) fn write(profile: &Path) -> Result<(), String> {
    let user = profile.join("user");
    std::fs::create_dir_all(&user).map_err(|e| format!("profile dir: {e}"))?;
    std::fs::write(user.join("registrymodifications.xcu"), SETTINGS)
        .map_err(|e| format!("profile settings: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Scratch;

    #[test]
    fn the_profile_turns_off_macros_links_and_the_network() {
        let dir = Scratch::new("office-profile");
        write(&dir.join("profile")).unwrap();
        let xcu =
            std::fs::read_to_string(dir.join("profile/user/registrymodifications.xcu")).unwrap();
        for setting in [
            r#"oor:name="MacroSecurityLevel" oor:op="fuse"><value>3<"#,
            r#"oor:name="DisableMacrosExecution" oor:op="fuse"><value>true<"#,
            r#"oor:name="DisableActiveContent" oor:op="fuse"><value>true<"#,
            r#"oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true<"#,
            r#"oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2<"#,
            r#"oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2<"#,
            r#"oor:name="ooInetProxyType" oor:op="fuse"><value>2<"#,
            r#"oor:name="ooInetHTTPProxyPort" oor:op="fuse"><value>9<"#,
            r#"oor:name="ooInetHTTPSProxyPort" oor:op="fuse"><value>9<"#,
        ] {
            assert!(xcu.contains(setting), "{setting}");
        }
        // Well-formed, so LibreOffice reads every item.
        assert_eq!(
            xcu.matches("<item ").count(),
            xcu.matches("</item>").count()
        );
        assert!(xcu.trim_end().ends_with("</oor:items>"));
    }

    #[test]
    fn a_profile_that_cannot_be_written_is_an_error() {
        let dir = Scratch::new("office-profile-blocked");
        // A file where the profile's folder must go.
        crate::test_support::write_creating(dir.join("profile"), "x");
        assert!(write(&dir.join("profile")).is_err());
    }
}
