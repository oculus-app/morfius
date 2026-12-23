//! Files the system would run rather than open. Their names come from remote
//! content (a Canvas file's name, a browser download) and their bytes from an
//! agent, so neither Open button hands one to the system: Launch Services and
//! ShellExecute start a `.command`, `.terminal`, `.app`, `.exe` or an
//! executable file, they do not show it.

use std::path::{Component, Path};

/// Extensions that start a program, an installer or a script host, on any of
/// the three systems. Compared lower-case, after trailing dots and spaces
/// (which Windows ignores) are cut.
const PROGRAM_EXTENSIONS: &[&str] = &[
    // macOS
    "app",
    "command",
    "terminal",
    "tool",
    "workflow",
    "action",
    "scpt",
    "scptd",
    "applescript",
    "osax",
    "pkg",
    "mpkg",
    "dmg",
    "prefpane",
    "saver",
    "xpc",
    "kext",
    "fileloc",
    "service",
    "wflow",
    // Windows
    "exe",
    "com",
    "bat",
    "cmd",
    "msi",
    "msp",
    "msix",
    "msixbundle",
    "appx",
    "appxbundle",
    "scr",
    "pif",
    "lnk",
    "url",
    "ps1",
    "psm1",
    "psd1",
    "vbs",
    "vbe",
    "js",
    "jse",
    "wsf",
    "wsh",
    "hta",
    "reg",
    "cpl",
    "msc",
    "gadget",
    "application",
    "appref-ms",
    "dll",
    "sys",
    "inf",
    "jar",
    "jnlp",
    "cab",
    // Linux
    "desktop",
    "appimage",
    "run",
    "sh",
    "bash",
    "zsh",
    "csh",
    "ksh",
    "fish",
];

/// Why `file` is not opened, or `Ok` when it may be. `shown` is the part of
/// its path to look inside for an app bundle (below the library, so a data
/// dir that sits in one does not refuse everything); `file` is the file
/// itself, for its extension and its permissions.
pub fn refuse_program(shown: &Path, file: &Path) -> Result<(), String> {
    let name = file
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let extension = name
        .trim_end_matches(['.', ' '])
        .rsplit_once('.')
        .map(|(_, e)| e.to_ascii_lowercase());
    let bundle = shown.components().find_map(|c| match c {
        Component::Normal(part) => {
            let part = part.to_string_lossy();
            let part = part.trim_end_matches(['.', ' ']);
            part.to_ascii_lowercase()
                .ends_with(".app")
                .then(|| part.to_string())
        }
        _ => None,
    });
    let refused = |what: &str| Err(format!("{name} {what}, so Oculus will not open it."));
    if let Some(bundle) = bundle {
        return Err(format!(
            "{name} is inside the app {bundle}, so Oculus will not open it."
        ));
    }
    if extension
        .as_deref()
        .is_some_and(|e| PROGRAM_EXTENSIONS.contains(&e))
    {
        return refused("is a program or a script");
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let executable = std::fs::metadata(file)
            .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0);
        if executable {
            return refused("is marked executable");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::{write_creating, Scratch};

    fn refused(shown: &str, file: &Path) -> bool {
        refuse_program(Path::new(shown), file).is_err()
    }

    #[test]
    fn programs_scripts_and_installers_are_refused_whatever_their_case() {
        for name in [
            "x.command",
            "x.TERMINAL",
            "x.Exe",
            "x.bat",
            "x.lnk",
            "x.scpt",
            "x.pkg",
            "x.dmg",
            "x.jar",
            "x.desktop",
            "x.AppImage",
            "x.sh",
            "x.docx.command",
            // Windows drops trailing dots and spaces before it looks at the type.
            "x.exe.",
            "x.exe ",
            "x.cmd. .",
        ] {
            assert!(refused(name, Path::new(name)), "{name}");
        }
    }

    #[test]
    fn documents_and_pictures_are_not() {
        for name in [
            "slides.pptx",
            "notes.pdf",
            "deck.key",
            "a.zip",
            "data.csv",
            "app.txt",
            "command",
            "photo.JPG",
            "x.command.pdf",
            "noextension",
        ] {
            assert!(!refused(name, Path::new(name)), "{name}");
        }
    }

    #[test]
    fn a_file_inside_an_app_bundle_is_refused() {
        let file = Path::new("courses/X/Tool.app/Contents/Resources/readme.txt");
        assert!(refused(
            "courses/X/Tool.app/Contents/Resources/readme.txt",
            file
        ));
        assert!(refused(
            "courses/X/Tool.APP/readme.txt",
            Path::new("readme.txt")
        ));
        assert!(!refused(
            "courses/X/Tools/readme.txt",
            Path::new("readme.txt")
        ));
        // Above `shown` does not count.
        assert!(!refused(
            "X/readme.txt",
            Path::new("/Applications/Foo.app/data/readme.txt")
        ));
    }

    #[cfg(unix)]
    #[test]
    fn an_executable_file_is_refused_with_or_without_an_extension() {
        use std::os::unix::fs::PermissionsExt;
        let dir = Scratch::new("open-program");
        for name in ["run", "slides.pdf"] {
            let file = dir.join(name);
            write_creating(&file, "#!/bin/sh\necho hi\n");
            assert!(!refused(name, &file), "{name} is not executable yet");
            std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
            let why = refuse_program(Path::new(name), &file).unwrap_err();
            assert!(why.contains("marked executable"), "{why}");
        }
    }
}
