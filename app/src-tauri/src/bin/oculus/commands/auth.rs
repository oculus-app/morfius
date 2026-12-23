//! `oculus auth`.

use crate::*;

impl Ctx {
    pub(crate) fn auth_status(&self) -> Result<(), String> {
        let canvas = app_lib::sources::canvas::Canvas::open(&self.data_dir);
        match canvas.whoami() {
            Ok(name) => {
                println!("{} as {name}", paint("connected", GREEN));
                Ok(())
            }
            Err(e) => Err(e),
        }
    }

    pub(crate) fn auth_ed(&self, token: Option<&str>) -> Result<(), String> {
        match token {
            Some(t) => {
                let name = app_lib::sources::ed::Ed::set_token(&self.data_dir, t)?;
                println!("{} as {name}", paint("connected", GREEN));
                Ok(())
            }
            None => {
                let ed = app_lib::sources::ed::Ed::open(&self.data_dir);
                let name = ed.whoami()?;
                println!("{} as {name}", paint("connected", GREEN));
                Ok(())
            }
        }
    }

    /// Show the institution profile, or check, detect and save a new Canvas
    /// address.
    pub(crate) fn auth_canvas(&self, address: Option<&str>) -> Result<(), String> {
        use app_lib::sources::institution;

        let inst = match address {
            None => institution::load(&self.data_dir)
                .ok_or("No Canvas address set — run `oculus auth canvas <address>`.".to_string())?,
            Some(address) => {
                let wanted = institution::normalise(address)?;
                let changing = institution::load(&self.data_dir).is_none_or(|i| i.canvas != wanted);
                if changing && self.rt.block_on(institution::library_exists())? {
                    return Err(institution::LOCKED.to_string());
                }
                institution::configure(&self.data_dir, address)?
            }
        };
        if self.json {
            return self.emit(&inst);
        }
        println!("canvas    {}", inst.canvas);
        let sign_in = match inst.sso_host.as_deref() {
            Some(host) => format!("single sign-on at {host}"),
            None => "Canvas's own login page".to_string(),
        };
        println!("sign-in   {sign_in}");
        Ok(())
    }

    /// Canvas sign-in goes through the university's IdP and needs a real
    /// browser: start the app and watch oculus-keyd for the session it
    /// stores.
    pub(crate) fn login(&self) -> Result<(), String> {
        if app_lib::sources::institution::load(&self.data_dir).is_none() {
            return Err(
                "No Canvas address set — run `oculus auth canvas <address>` first.".to_string(),
            );
        }
        let canvas = app_lib::sources::canvas::Canvas::open(&self.data_dir);
        if let Ok(name) = canvas.whoami() {
            println!("{} as {name}", paint("already connected", GREEN));
            return Ok(());
        }

        let mut watch = app_lib::auth::SignInWatch::begin(&self.data_dir)?;

        println!("opening Oculus for Canvas sign-in…");
        #[cfg(target_os = "macos")]
        let launched = std::process::Command::new("open")
            .args(["-a", "Oculus"])
            .status()
            .is_ok_and(|s| s.success());
        #[cfg(not(target_os = "macos"))]
        let launched = false;

        if !launched {
            println!("could not launch the app — start Oculus yourself and sign in.");
        }
        println!("waiting for the session (Ctrl-C to give up)…");

        // Poll: what oculus-keyd reports is the only signal that crosses processes.
        for _ in 0..600 {
            std::thread::sleep(std::time::Duration::from_secs(1));
            if !watch.poll() {
                continue;
            }
            match app_lib::sources::canvas::Canvas::open(&self.data_dir).whoami() {
                Ok(name) => {
                    println!("{} as {name}", paint("connected", GREEN));
                    return Ok(());
                }
                Err(_) => watch.declined(),
            }
        }
        Err("timed out waiting for sign-in".to_string())
    }

    pub(crate) fn logout(&self) -> Result<(), String> {
        // Drops the SSO session too, so the next login is a fresh one.
        let had = app_lib::auth::sign_out(&self.data_dir)?;

        println!(
            "{}",
            if had {
                paint("signed out", GREEN)
            } else {
                paint("no session to clear", DIM)
            }
        );
        Ok(())
    }
}
