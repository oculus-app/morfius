# Auth & sessions

Three services, three credentials — all derived from one Canvas session
cookie, at whichever university the institution profile names. One secret
keyd keeps is not: WebKit's WebCrypto master key
([below](#webkits-webcrypto-master-key-comes-from-keyd-per-build)).

## Where

| Piece | Location |
| --- | --- |
| The app's side of the sign-in: login window, hand-over from a login window or browser tab, startup restore, sign-out, the CLI's sign-in watch | `app/src-tauri/src/auth/` |
| Canvas requests through keyd's `canvas` route; session probe (`Valid`/`Rejected`/`Unreachable`) | `app/src-tauri/src/sources/canvas/` |
| Staging the CLI into the bundle | `app/scripts/stage-cli.mjs` |
| Startup probe | `app/src-tauri/src/auth/startup.rs` |
| Whose Canvas session a browser hands over: the identity check before a parent-domain cookie replaces the held one | `app/src-tauri/src/auth/identity.rs` |
| Ed token minting via LTI | `app/src-tauri/src/sources/ed/lti.rs` |
| Echo360 session via LTI, per-course cache | `app/src-tauri/src/sources/echo360/auth.rs`, `app/src-tauri/src/lectures/mod.rs` |
| Echo360 page embeds: per-link launch, Bearer, CDN signing; the shared Bearer | `app/src-tauri/src/sources/echo360/embed/`, `app/src-tauri/src/sync/scrape/embeds/state.rs` |
| Frontend auth state | `app/src/hooks/sync/useAuth.ts` |
| Handing the session to the in-app browser; WebView2 write/readback sequencing | `app/src-tauri/src/shell/browser/seed.rs`, `app/src-tauri/src/shell/browser/windows.rs` |
| Keychain entry lifecycle (the fallback for MinerU, Voyage and Groq when keyd is absent) | `app/src-tauri/src/providers/credentials/keychain.rs` (`Secret`), `app/src-tauri/src/providers/credentials/mod.rs` |
| keyd's login sessions: the vault entries, the cookie rule, the two markers, the `session_*` ops and `sign_out`, the one-time import of the old session files | `app/keyd/core/src/session/`, `app/keyd/core/src/ops/session.rs`, `app/keyd/core/src/ops/legacy.rs` |
| The `canvas` and `ed` routes of `forward` (cookie and `x-token` attached by keyd), its path rules and streaming; the Canvas route's judging of a rejected request | `app/keyd/core/src/forward/`, `app/keyd/core/src/ops/forward.rs` ([architecture.md](./architecture.md#oculus-keyd-is-the-only-process-meant-to-read-its-key)) |
| The `oculus-keyd` client, which the Voyage, MinerU and Groq keys go through when keyd is installed | `app/keyd/core/src/client.rs` (`credentials::Credentialed`), `app/src-tauri/src/providers/credentials/mod.rs` (`CloudKey`) |
| WebKit's WebCrypto master key: the per-build names and items, the key's text form, keyd's `webcrypto_key` and its import, the client call | `app/keyd/core/src/names.rs` (`WEBCRYPTO`), `app/keyd/core/src/webcrypto.rs`, `app/keyd/core/src/ops/webcrypto.rs`, `app/keyd/core/src/client/webcrypto.rs`, the app's reader `app/src-tauri/src/shell/webcrypto/mod.rs` (`fetch`) |
| Deleting the Okta sign-in details an earlier build saved: keyd's `purge_retired`, its client call, the app's launch step | `app/keyd/core/src/ops/retired.rs`, `app/keyd/core/src/client/retired.rs`, `app/src-tauri/src/auth/retired.rs` |
| Calendar links (`.ics` addresses): the `calendar.link.<id>` name family, the shared HTTPS fetch policy, keyd's `fetch_link` op and client call, and the app's keychain fallback | `app/keyd/core/src/names.rs` (`is_calendar_link`), `app/keyd/core/src/link.rs`, `app/keyd/core/src/ops/link.rs`, `app/keyd/core/src/client/link.rs`, `app/src-tauri/src/sources/ics/store.rs` |
| Handing the key to WebKit: the data-store delegate, its once-per-process cache, where it is installed | `app/src-tauri/src/shell/webcrypto/delegate.rs`, `app/src-tauri/src/shell/webcrypto/cache.rs`, `install_default` in `app/src-tauri/src/shell/webcrypto/mod.rs` (called first in `app/src-tauri/src/lib.rs`'s setup) |
| Institution profile: the Canvas address, sign-in detection and its redirect walk, the UniMelb migration, telling keyd | `app/src-tauri/src/sources/institution/`, `app/src-tauri/src/sources/institution/probe.rs` |
| The site keyd sends the session to, and `site_set` | `app/keyd/core/src/site.rs`, `app/keyd/core/src/ops/site.rs` |
| The check every credential call through keyd passes first: keyd's client side and the app's | `app/keyd/core/src/client/bound.rs`, `app/src-tauri/src/sources/institution/keyd.rs` |
| Canvas address UI, the profile on the frontend | `app/src/components/settings/web/CanvasAddress.tsx`, `app/src/stores/sync/institutionStore.ts` |
| The guard that no university or single region is named in app code | `app/tests/repo/uniAgnostic.test.ts` |
| Start over | `app/src-tauri/src/library/storage/start_over.rs`, `app/src/components/settings/library/StartOver.tsx` |

## Oculus works at any university

Every student types their own Canvas address, so nothing in app code may
assume which university, or which region of a service, they are at.

- **What differs per university comes from the profile**
  ([below](#one-institution-profile-says-which-university)): Rust through
  `sources::institution` (`canvas_base`, `current`, `load`), the frontend
  through `institutionStore`. A link the frontend builds before the profile
  has loaded is resolved when clicked (`canvasFileLink` in
  `app/src/lib/files/canvasLinks.ts`). A read that fails is not repeated on
  its own: the store keeps the reason (`loadError`), and Settings → Canvas
  shows it in place of the address with a *Try again*.
- **What a launch reveals is learned, then saved to the profile**: Ed's API
  host and web region from the page its LTI launch lands on, the Echo360
  tool from the course's tabs, and the words of the intro's voice-over from
  two lectures' captions
  ([sync.md](./sync.md#saved-transcripts-are-in-lecture-time)). A feature that
  needs one before any launch
  says so in its error rather than guessing a region.
- **A regional service is checked against all of its regions**, never one:
  Echo360's hosts are listed in `app/src-tauri/src/sources/echo360/embed/region.rs`, and
  the calls after a launch go to the host it landed on.
- **UniMelb appears only where an install from before the profile needs it**:
  `institution::unimelb()`, keyd's `Site::unimelb()` and tests.
  `app/tests/repo/uniAgnostic.test.ts` scans app code (comments, tests and
  fixtures aside) for a university's domain or a single Echo360 or Ed region
  and fails `bun run test` on a hit outside those files.

## One institution profile says which university

`institution.json` in the data dir holds the Canvas address (`https://host`),
the path the sign-in window opens, the IdP type (`okta` or `other`) and its
host, and what launches have learned: the Echo360 tool fallback,
Ed's API base and web region, the words of the Echo360 intro's voice-over
(`echo360_intro_words`), course-code prefixes that are never subjects. It is a file, not
a `settings` row, because synchronous code needs the Canvas host without a
database pool; reads are cached on the file's mtime, so the CLI and the app see
each other's writes. Within a process every write, and each launch's
read-change-write (`institution::learn`), holds one lock, taken after keyd's
site lock, and lands through a unique temporary file.

- **The student types one thing**, their Canvas address, in Settings → Canvas
  or `oculus auth canvas <address>`. `institution::configure` keeps only the
  origin, proves it is Canvas (an anonymous `/api/v1/users/self` answers 401
  `{"status":"unauthenticated"}`), and walks the sign-in redirects with no
  session (`probe::walk`): `/login` first, then `/login/saml`. The login path
  and the SSO host are the first path, and its landing off Canvas, that
  answers a sign-in request (a SAML, OAuth/OIDC or CAS URL,
  `is_idp_request`): a portal page that offers a choice of providers
  (Oxford's, NUS's) is not one, and none found leaves the host unset and the
  path `/login`.
- **An install older than the profile is UniMelb's.** A missing file beside an
  old cookie file, keyd's authenticated flag or signed-out marker, or a non-empty `courses/` gets the UniMelb profile written
  (`institution::unimelb`). A fresh install has none of those (the database
  alone is no evidence — the app creates it before anyone signs in), so Canvas
  stays unset until the student enters an address.
- **The address cannot change under a library.** Subject rows are keyed by
  Canvas course id, which another Canvas reuses, so a new address is refused
  while `subjects` has rows. Start over (Settings → Storage) signs out, leaves a
  `start-over` marker in the state
  folder and restarts; the next launch empties the data dir before any thread
  or database handle exists, the student's own folders and files at its top
  (My Drive) included, keeping (all in `.oculus/`) the two cloud usage
  files, the downloaded models (`models/`), keyd's vault, socket and `bin/`, and
  beside it `.library-move/`, the record of which layout the folder is in. The
  marker is written only once sign-out has succeeded, so a failed Start over
  deletes nothing. The frontend clears its library-scoped
  `localStorage` keys first and puts them back if the command fails.
- Saving checks the address before changing anything (`institution::probe`),
  then has keyd take the new site (`institution::accept`): a keyd that refuses
  it leaves the session and the profile as they were. A different address then
  signs out (`auth::commands::end_session`, while the old hosts are still the
  profile's, so the browser jar loses the old session) (`institution::apply`); a
  failure there stops before the profile is saved.
- Re-saving the same address re-detects the sign-in, except that a university
  the profile names as Okta (`Institution::names_okta`) keeps the stored
  profile: detection never finds Okta, and dropping the SSO origin would be a
  move to keyd, which drops every session.

## keyd sends the session only to the profile's university

keyd holds its own copy of the origins it may send to, the *site*
(`keyd_core::site::Site`: Canvas, the login path, the SSO origin when the IdP is
Okta, Ed), sealed in the vault as `keyd.site`, so no file another process can
edit decides where a cookie goes. The `canvas` and `ed` routes read it; a vault
without one is UniMelb's.

- The app sets it with `site_set` (app and CLI only) from the profile
  (`Institution::site`): before saving a new address, when a launch learns
  Ed's API host, and at startup before the session is restored. keyd hears
  first, so a refusal leaves the profile unchanged; with keyd absent there is
  no session to send anywhere.
- **Nothing goes through a keyd that has not taken the profile's site.** The
  app and the CLI register `institution::bound` with keyd's client
  (`keyd_core::client::bound`), which runs it before `session_put`,
  `session_get` and every `canvas` or `ed` request. It passes once keyd has
  taken the profile's site in this process,
  telling it first when it has not (keyd was absent at launch, or the CLI
  moved it). A keyd too old for `site_set` serves UniMelb and passes only
  there; anywhere else every call fails with `KeydError::Site` saying keyd
  needs an update, the login window refuses to open with that message (which
  `useAuth`'s `error` puts beside the button that asked), and a launch with a
  stored session reports it expired. While Settings moves to a
  new address the check refuses everything, and a profile change holds it
  from telling keyd to saving the file.
- **keyd checks the claim too.** `session_put` and `forward` carry the Canvas
  origin the check answered (`"canvas"`), and keyd refuses one that is not its
  site's (`site` error), under the vault's lock for a put. A `forward` reads its
  session with the site on every send and stops if the site moved since it
  began, and absorbs a rotated cookie only while the site is still that one,
  so an answer from the old university never lands in the new one's session.
  `site_set` drops the sessions and stores the site in one vault write.
- **Moving Canvas's or the SSO host's origin is moving university**: under
  `exclusive::Flight`, keyd drops all three sessions and the authenticated flag.
  Moving only Ed's origin drops only Ed's token. A cookie is never sent to an
  origin other than the one it was made for.
- `site_set` refuses an origin that is not a bare `https://host` and a login
  path that is not a plain path on Canvas.
- **The site follows the profile's IdP.** `Institution::site` sends the SSO
  origin when the profile says `okta` (`names_okta`).


## Canvas authenticates by session cookie only

Universities commonly disable students' self-service access tokens (UniMelb
does — only an admin can issue one), so every request carries a snapshotted
`canvas_session` cookie, everywhere. Do not propose `Authorization: Bearer`.
(The "New Access Token" button's text is on the page either way; only its
`disabled` attribute tells you.)

- Sign-in goes through whatever the university uses — SAML, CAS, OIDC or
  Canvas's own form — so the first login happens in a visible app WebView
  opened at the profile's login path. It waits only for a signed-in Canvas URL
  on the profile's host, so it is the same for every IdP. The session lives in
  keyd's vault ([below](#with-keyd-installed-keyd-holds-the-login-sessions)):
  the login window and browser tabs read their webview's Canvas and SSO cookies
  and hand them to keyd with `session_put` (`auth::save_session_cookie`),
  skipping any host with
  no cookie yet and logging a refused put. Capture reads the whole jar and
  selects cookies for each host: the host's own, and a parent domain's only
  when it is the university's own (`institution_domain`; never `.google.com`
  or `.instructure.com`, `shell::browser::scope`); same-named cookies prefer
  a server cookie over an unchanged host copy written by seeding, then the
  more specific domain. A parent domain's cookie can be set by any sibling
  host of the university, so when one is in the Canvas header and keyd holds
  a different Canvas session, nothing is stored (the SSO header with it) until
  Canvas says both are one user: `auth::identity` asks the held session through
  keyd and the candidate directly (`/api/v1/users/self`, over `https`, no
  redirect), and a different user, a candidate Canvas refuses, or a held
  session it cannot check refuses the store. A held session Canvas has
  already turned down is replaced by one it accepts. A header that is the held
  one, a first sign-in and a header with only host cookies are stored
  unasked. Wry's macOS `cookies_for_url` only matches
  the exact domain and can omit cookies the browser sends. An authenticated
  flag, which keyd owns, means "we believe we have a session".
- The session has no cookie-side expiry: the server extends it on use. There
  is no remember-me cookie — once dead, it is rebuilt by signing in again in the window.
- On launch a thread asks keyd for the flag; with it present the app starts
  connected while the thread probes the session: `Valid` confirms, `Rejected`
  clears the flag through `session_mark(false)` (keeping the SSO session) and
  emits `canvas-auth-expired`, `Unreachable` (no answer, a Canvas 5xx, or keyd
  not running) stays connected. A keyd that cannot be asked reads as not
  signed in, logged once. `get_auth_status` is the flag or this run's
  in-memory state, read off the main thread.
- Signing out (Settings or `oculus auth logout`) is keyd's `sign_out`: it
  deletes the Canvas, SSO and Ed sessions and the flag, and writes
  `canvas-session/signed-out`. The SSO one goes too, or the in-app browser
  would pass through SSO and re-save a Canvas session. The app's sign-out
  (`auth::commands::end_session`) emits `canvas-signed-out` for every
  `useAuth`. With keyd absent there is nothing to drop.
- `session_mark(true)` removes the `signed-out` marker.
- Settings' sign-out first deletes the university's session cookies at
  Canvas and the SSO host (`shell::browser::clear_sessions`): those set on the
  host and those on a parent inside the university's own domain. Otherwise a
  tab still signed in would save the session straight back. `oculus auth logout`
  cannot reach a running app's
  jar, so a Canvas tab open there can still re-save the cookie.

## The in-app browser is seeded with the same sessions

`canvas_session` is HttpOnly and session-scoped, so the browser keeps it in
memory only and keyd's copy is the one that survives a restart. The SSO host's
cookies are kept beside it (written by the browser),
so a page that redirects to SSO passes straight through.

- `shell::browser::seed_sessions` asks keyd for both (`session_get`, app only) on a
  thread of its own, because the first call after an update can wait on the
  credential prompt. At startup and before any tab, navigation or reload on the
  university's hosts, every bare `name=value` pair is scoped to its host in the
  shared browser jar. macOS uses `WKHTTPCookieStore` with completion handlers
  (Tauri has no cookie setter there); Windows uses Tauri's `set_cookie`, then
  reads `cookies_for_url` on the worker thread until the queued writes are
  confirmed. The load waits for that confirmation; a failed write leaves it
  stopped and logs the error. With keyd absent, or holding no session, it
  seeds nothing and the load goes on.
- **A seeded cookie is `Secure` on path `/`, and `HttpOnly` as the jar's own
  copy was** (`seeded_http_only`); a cookie the jar does not hold is
  `HttpOnly` only for the session cookies (`canvas_session`, `sid`, `idx`),
  so `_csrf_token` stays readable by Canvas's own script. macOS builds each
  cookie by parsing a `Set-Cookie` line for `https://<host>/`
  (`NSHTTPCookie::cookiesWithResponseHeaderFields_forURL`, from
  `set_cookie_header`) and keeps it only if exactly that name, value and flag
  come back; a name or value that could end the cookie or the header early
  (a control character, `;`, `,`, or whitespace or `=` in a name) is never
  seeded.
- The university's hosts are the Canvas host, the SSO host, and the domain
  they share when it is the university's own (`institution_domain`:
  `unimelb.edu.au`, never a public suffix like `edu.au` or a shared host like
  `instructure.com`).
- **A shared identity provider is not the university's.** An SSO host that is
  neither Okta's nor inside the university's own domain
  (`Institution::session_sso_host`: accounts.google.com,
  login.microsoftonline.com) also holds the student's own accounts, so no SSO
  session is captured into keyd, seeded or cleared for it; only Canvas's is.
- Windows uses WebView2's default profile for the main view, browser tabs and
  the login window. A separate login `data_directory` would split their jars.
  WebView2's `AddOrUpdateCookie` overwrites same-scoped HttpOnly cookies;
  macOS deletes the old same-named cookie set on that host before setting its
  replacement. A name the jar holds on a parent domain is not seeded, since a
  host-only copy would shadow a cookie that may be the student's own, and the
  host copy is deleted only when the parent's value is the stored one
  (`seed::plan`): a parent cookie of another value may be one a sibling host
  planted, and the student's own copy is then the only one worth sending.
  Windows seeding and clearing are serialized, and clearing reads back the
  jar before sign-out continues. Cookies for unrelated hosts remain intact.
- Canvas cookies always replace the jar's; the SSO host's only fill gaps,
  unless keyd's header differs from the last one seeded this run (compared by
  hash) — while the app runs, the browser's own SSO session is the freshest.
- A signed-in Canvas page (`auth::is_authenticated_url`) hands both cookie
  sets to keyd, deduped by name, so the scraper inherits the fresher cookie. A
  signed-out page never does: it would store Canvas's anonymous cookie over the
  good one. The page-load callback starts a worker thread for both the jar
  snapshot and keyd calls; WebView2 cookie reads deadlock on the event loop.
- If the app is not connected when that happens, someone signed in by hand in
  the tab. `auth::tab::confirm_browser_sign_in` checks the stored session with
  Canvas and, if Canvas accepts it, connects the app.

## Every sign-in ends in one place

The login window and a browser tab each store their session their own way, then
use the shared recording and announcement in `auth`. Tabs call
`auth::session_established`; the window separates the blocking recording from
the announcement so closing it can cancel a pending confirmation. Both set the
flag with `session_mark(true)`, which also removes the signed-out marker; if
keyd cannot record that, the app is not signed in and the UI gets
`canvas-auth-cancelled`. They then set the in-memory state and emit
`canvas-auth-success`. The login window captures
cookies after a signed-in Canvas page finishes loading and reports success
only once the stored session passes the Canvas API probe. A failed capture or
probe leaves the window open, and another completed Canvas load can retry
(including a load that arrived while the probe ran);
closing the window while confirmation runs cancels it. The window goes only
where a browser tab may (`shell::browser::scheme::may_navigate`, its
`on_navigation`): `http`/`https` pages and a site's own `blob:`, `data:` and
`about:` frames, never `file:`, `asset:`, a Tauri scheme or another app's
([viewers.md](./viewers.md#the-in-app-browser-is-a-native-page-per-tab-owned-by-rust)).

`oculus auth login` opens the app and waits for a sign-in it did not make
itself. The signal is keyd's `session_status`: a sign-in is new when Canvas is
held and the flag is on, and either was not true at the start or `generation`
differs from the last reading (`auth::signed_in_since`). `generation` restarts
when keyd does, so a restart that lands on the same number is caught by the
flag flipping on. A Canvas cookie rotating also changes `generation`, so the
command confirms with Canvas before reporting success.

## The CLI ships beside the app

The CLI sits next to the app (`Contents/MacOS/` on macOS; the install
directory on Windows), because keyd's caller check admits only executables
from the install, and every op but `ping` also requires the `app` or `cli`
role (`ops::require_role`, called once by `dispatch`); ffmpeg, which ships in
the bundle, is refused. It is listed under `externalBin` in `tauri.conf.json`
("external" means prebuilt, not left out of the bundle), and
`app/scripts/stage-cli.mjs` builds and stages it in `binaries/`.
`tauri-build` validates every `externalBin` path even while building `oculus`
itself, so the script writes an empty placeholder for that build and removes
it on failure.

## With keyd installed, keyd holds the login sessions

The vault holds three more entries: `session.canvas` and `session.sso`, each a
`name=value; …` cookie header, and `session.ed`, Ed's `x-token`. They are filled
by `session_put` and by Canvas's own `Set-Cookie` rotation, and read by
`forward`, `session_get` and `session_status`.

- **A session is used through `forward`, never read out.** The `canvas` route
  sends `Cookie: <session.canvas>` and the `ed` route `x-token:
  <session.ed>`; a client cannot set `Cookie`, `X-Token` or `Authorization`
  itself, and neither route's reply carries `set-cookie`, `authorization` or
  `x-token`. With no session stored, `forward` answers `missing`.
  The routes, paths and streaming are in
  [architecture.md](./architecture.md#oculus-keyd-is-the-only-process-meant-to-read-its-key).
- **Cookies leave keyd only through `session_get`, to the app.** It returns
  `{"canvas", "sso"}` (a string or null each, never Ed's token) so the app can
  seed the in-app browser's cookie store; any other role gets `caller`.
  `session_put {kind, value}` (`canvas`, `sso` or `ed`; app or CLI) replaces a
  whole session, as a browser sign-in snapshot or a pasted Ed token does.
  `session_clear {kinds?}` (app or CLI; every kind by default) removes sessions
  and does not touch the markers. `session_status` reports
  `canvas`, `sso`, `ed`, `authenticated` and `signed_out` as booleans, and
  `generation` as a number.
- **The generic ops never write a session.** `store` and `delete` refuse
  `session.*`; `has` reports presence.
- **A value is at most 24 KiB of printable ASCII.** It rides in the request's
  header line (64 KiB, JSON-escaped); the client checks before sending and
  keyd checks again.
- **Canvas's `Set-Cookie` keeps the session current.** Every answer from the
  `canvas` route, a redirect included, is merged into `session.canvas` by
  `session::cookie::merge_set_cookie`, under the vault's lock. Only the leading
  `name=value` is read: a rotated cookie keeps its place, a new one goes last,
  and one with an empty value, a `Max-Age` of 0 or less, or (without
  `Max-Age`) an `Expires` in the past is removed. A cleared session is not
  recreated by a late answer, and a merge past the size limit is dropped. Ed's
  `Set-Cookie` is ignored.
- **A generation counter** in keyd's memory counts every put, clear and
  absorbed change (`State::session_generation`); `session_status` reports it,
  and it restarts at 0 when keyd exits idle.
- **Keyd owns the two markers**, in the state folder's `canvas-session/`: `authenticated` ("a
  session Canvas accepted is held"; the startup probe reads it) and
  `signed-out` (a sign-out with no session established since). `session_mark
  {authenticated}` (app or CLI) is for a person's sign-in in the login window, a
  tab or the CLI: `true` sets the flag and lifts `signed-out`, `false` only
  clears the flag. `sign_out {}` (app or CLI) clears all three sessions and the
  flag and writes `signed-out`; it replies `{"had": bool}`.
- **The old session files are imported once.** The first session op or `canvas`
  or `ed` forward after keyd starts moves
  `canvas-session.cookie`, `sso-session.cookie` and `ed-session.token` into the
  vault, unless it already holds that session, and deletes each file
  (`keyd.imported.session.<kind>` records it). `session_clear` and `sign_out`
  import first, so a cleared session is never brought back from an old file.

## Saved Okta sign-in details are deleted at launch

Morfius stores no sign-in username, password or TOTP secret, and deletes any
that an earlier build saved. On every launch, after the session restore
starts, `auth::retired::run` asks keyd to `purge_retired` (app or CLI). keyd
removes every `okta.*` vault entry and the keychain items under
`com.oculus.unimelb-sso` (`username`, `password`, `totp_secret`), and touches
no other secret. Only when keyd is absent does the app delete those keychain
items itself; any vault entries then wait for keyd. With nothing saved it does
nothing and logs nothing. Otherwise it logs the names it removed, never a
value. A failure is logged, holds nothing up and is retried on the next
launch.

## WebKit's WebCrypto master key comes from keyd, per build

WebKit wraps every `CryptoKey` a page saves to IndexedDB with one 16-byte
master key, which it keeps in a login-keychain item of its own. An ad-hoc signed
dev build is a new program
to that item's access list after every rebuild, so its prompt comes back each
time. keyd keeps a copy of the key and serves it to the app, and the app
hands it to WebKit through each data store's delegate, so WebKit never reads
its item.

- **One key per WebKit application.** WebKit files the key under the app's
  bundle identifier, or else its executable's name: account
  `com.apple.WebKit.WebCrypto.master+app` for the dev build and
  `…+com.tchan.oculus` for the bundle, a generic password with no service.
  Both builds share one vault, so each has its own entry,
  `webkit.webcrypto.app` and `webkit.webcrypto.com.tchan.oculus`
  (`names::WEBCRYPTO`).
- **`webcrypto_key {app}` replies `{"key", "source"}`, to the app only**, and
  only for the application the caller is: the peer check names it
  (`Caller::application`: the bundle's `CFBundleIdentifier`, or the dev
  executable's file name), and any other `app` is `caller`. A wrong key fails
  silently (IndexedDB returns `undefined` for encrypted records), so
  neither build can be handed the other's. An `app` with no entry is `request`.
- **The key travels as text**: the padded standard base64 of the 16 bytes,
  24 characters, as WebKit's item holds it (`crate::webcrypto`). keyd stores
  and sends exactly that; the client decodes it to 16 bytes. A value that does
  not decode to exactly 16 bytes is never served, stored or replaced.
- **The first request copies WebKit's item in.** `source` says where the key
  came from: `vault`, `keychain` (WebKit's item, read as WebKit reads it, by
  account alone, and left in place, never changed) or `minted` (16 fresh
  bytes). keyd makes a key only when the keychain says no such item exists; a
  refused prompt, a denied read or any other failure is `keychain`, stores
  nothing, and is asked again next time. Racing first requests wait on one
  read (the import lock) and get the same key; the vault keeps whichever key
  it held first.
- **The generic ops never touch it.** `store` and `delete` refuse the two
  names, and `sign_out` leaves them. `has`
  reports presence.
- **Any error leaves the key to WebKit.** Whatever `Client::webcrypto_key`
  returns other than a key (`Absent`, `Keychain`, `Caller`, …), the caller
  hands WebKit nothing and WebKit reads its own item. The app's reader,
  `shell::webcrypto::fetch`, names the application as WebKit does (the main
  bundle's identifier, else the process name), returns the 16 bytes or `None`,
  and logs a failure or a first copy with `elog!`, never the key. It blocks on
  keyd, which can wait on a keychain prompt, so it runs off the main thread.
- **The app hands WebKit the key through a website data store delegate.**
  Before it reads its keychain item, WebKit asks the store's delegate (private
  `-[WKWebsiteDataStore set_delegate:]`, macOS 15+) with
  `webCryptoMasterKey:`, for page, dedicated-worker and service-worker
  IndexedDB alike. One delegate (`shell/webcrypto/delegate.rs`) is set on
  the default store (the main webview, browser tabs and the Canvas sign-in
  window, whose `data_directory` WKWebView ignores) first thing in setup,
  before the run loop turns. WebKit asks only when a web process does, over
  the run loop, so no page can ask first. The delegate answers the 16 raw bytes, or
  nil, which sends WebKit to its own item. A store without `set_delegate:` is
  left to WebKit, logged once.
- **keyd is asked once per process.** WebKit asks on the main thread, on
  every wrap and unwrap, and keeps nothing. The first ask runs `fetch` on a
  thread of its own and queues WebKit's completion handler; asks meanwhile
  queue theirs. The answer comes back to the main thread
  (`run_on_main_thread`), calls each handler exactly once, and is kept for
  every later ask (`cache.rs`), `None` included: a failed first read leaves
  WebKit on its keychain item until the app restarts. The log says
  `webcrypto: store <uuid|default> asks Oculus for the master key` per store,
  then `WebKit asked for its master key; asking oculus-keyd` and `answered N
  waiting request(s) with keyd's key` (or `with nothing; …`).

## Calendar links live in keyd under `calendar.link.<id>`

A calendar link's secret `.ics` address is held as a credential and never
stored in SQLite, logged or returned to the UI. `normalize_url` reads the
`webcal://` prefix with `str::get`, never a byte slice, so a non-ASCII address
can't panic and put itself in a panic message.

- **Name family**: `calendar.link.<id>` (`<id>` = `external_calendars.id`,
  1–20 ASCII digits) in `app/keyd/core/src/names.rs` (`is_calendar_link`),
  accepted alongside `KNOWN` by `secret_name`. The generic `store`, `has` and
  `delete` ops manage it directly; `KNOWN` itself is unchanged.
- **`fetch_link { name }`** (`app/keyd/core/src/ops/link.rs`, client
  `Client::fetch_link` in `app/keyd/core/src/client/link.rs`): gated to the
  `app` and `cli` roles like `store`. keyd reads the stored address, rewrites
  `webcal://` to `https://`, refuses any non-`https` scheme, GETs it with at
  most 5 `https` redirects, a 10 MiB body cap and a 30 s connect/read timeout
  (`app/keyd/core/src/link.rs`), and returns `{"status", "body_len"}` plus the
  raw body bytes. Every error names the link (`calendar.link.<id>`), never
  the address.
- **Keychain fallback**: only on `KeydError::Absent` (mirroring `CloudKey`),
  `app/src-tauri/src/sources/ics/store.rs` stores the address in keychain
  service `com.tchan.oculus.calendar` under account `calendar.link.<id>` and
  fetches it in-process through the same `keyd_core::link::fetch_url` policy.
  `Absent` also covers keyd restarting, so a link added then lands in the
  keychain: a fetch that keyd answers `missing` reads that item, stores it in
  keyd, deletes it from the keychain and fetches through keyd; Remove deletes
  the keychain item as well as keyd's entry.

## A rejected Canvas request is returned as it is

`State::forward` (`app/keyd/core/src/ops/forward.rs`) judges each `canvas`
answer (`forward/rejection.rs`) and returns a rejected one as it is, once, its
`Set-Cookie` not absorbed. The session is **rejected** when it is missing, the
answer is a 401 (except one whose body says `"status": "unauthorized"`: Canvas
telling a signed-in user "not allowed", which a new login cannot fix), or the
answer is a 301, 302, 303, 307 or 308 whose `Location` is the SSO host or
Canvas's `/login`. A 403, 404, 5xx or a redirect to a file host is never a
rejection. A request judged at its head is never retried; a streamed one is
judged before any body byte is relayed. No cookie is in any reply or log.

- **No session is `missing`.** With nothing stored, `forward` answers
  `missing` and sends nothing.
- **A 404 from the API can be a dead session too.** Canvas answers some
  course endpoints (a course's `/tabs`) with a 404, not a 401, once the
  session has expired, and the body is the same as a real 404's, so keyd
  cannot judge it. The app's client does (`Canvas::get_hop`): the first API
  404 a `Canvas` meets asks `/api/v1/users/self`; a rejected answer is the
  error, and any other leaves the 404 as it was.
- **The socket waits on the origin.** A session route's client timeout is
  `client::SESSION_TIMEOUT`, ten minutes per read; keyd's own stall detector
  bounds a download.

## Ed mints its `x-token` from Canvas

Ed has no third-party OAuth; every API call carries the web app's `x-token`
JWT. `app/src-tauri/src/sources/ed/lti.rs` mints it by walking the Canvas → Ed LTI 1.3
launch (tool page → `oidc_login` → Canvas `/api/lti/authorize` → `launch` →
one-shot `?_logintoken=` → `POST /api/login_token`). Tokens last about two
weeks, are renewed with `POST /api/renew_token` on each sync, and a dead one
is re-minted. The token lives in keyd's vault (`session.ed`) and is attached by
keyd's `ed` route, the one route that also takes a PUT (completing a lesson
slide, [sync.md](./sync.md)); `ed.rs` never reads it back, except that a
renewal's body carries the new token, which it hands to `session_put`. Every
`ed`-route request, the renewal included, waits at the process-wide Ed pacer
([sync.md](./sync.md#ed-requests-are-paced)); the two direct requests do not. The Canvas legs of the
walk go through the `canvas` route, the other hosts' cookies are jarred in the
process, and `POST /api/login_token`, which has no session to attach, is a
direct request. `oculus auth ed <TOKEN>` is a manual override: the token is
checked against `/api/user` directly, and only a good one is stored.

## Echo360 has no stored credential

Each session is minted on demand from the Canvas session (the tool page comes
through keyd's `canvas` route) by POSTing the course's LTI external-tool form (see
[sync.md](./sync.md#echo360-is-an-lti-launch-with-up-to-two-streams)), and
`app/src-tauri/src/lectures/mod.rs` caches it per course.

## An embedded Echo360 video launches per link and plays on a Bearer token

A video embedded in a Canvas page is a different LTI launch from the course
one, keyed by the embed's `linkId` (`app/src-tauri/src/sources/echo360/embed/`):

1. GET the embed's Canvas `external_tools/retrieve` URL through keyd's
   `canvas` route. It answers an LTI form; a page without one is reported as a
   possibly lapsed Canvas session. The URL comes from page markdown, so
   `embed::retrieve_url` accepts only a retrieve on the profile's Canvas of a
   `<region>/lti/…?linkId=` URL naming that same link, and rebuilds it. The
   regions are Echo360's own hosts (`echo360.org`, `echo360.net.au`, …,
   listed in `app/src-tauri/src/sources/echo360/embed/region.rs`), since the
   form Canvas signs is posted there.
2. POST the form to Echo360 with redirects off; its target must be a region
   too. It answers a redirect to
   `/ui/player/<mediaId>?sessionId=…&secureLinkAccessDataId=…` on that region,
   which every later call uses; the only cookie is `PLAY_SESSION`, and there
   is no `ECHO_JWT`.
3. GET `/api/ui/sessions/<sessionId>` on the same cookie jar, at once: the
   session id goes stale within minutes. It answers 204 with the JWT in the
   `token` *response header*.
4. Send that JWT as `Authorization: Bearer` to
   `/api/ui/echoplayer/secure-link-access-datas/<sl>/media/<mediaId>/player-properties`.

One Bearer serves every link on its region and lives about 13 hours, so the
app keeps one in `EmbedBearer`, with the region that minted it, and reuses it
for that region's links until five minutes before its `exp`. A link's media
and secure-link ids never change, so they are cached in `echo_embeds`
([sync.md](./sync.md#an-embedded-echo360-video-is-resolved-and-downloaded-by-its-card));
with both cached and a live Bearer, no launch runs, which matters because every
launch records a view in Echo360. A Bearer turned down with 401/403 is dropped
and replaced from a fresh launch, once.

The CDN takes neither the Bearer nor a cookie. A URL is signed by **replacing**
its query with the `queryString` of the `sourceQueryStrings` entry whose
`uriPattern` (a `*` glob) matches it (`embed::sign`); appending to the
existing query 403s, as does the bare URL.

## Gotchas

- Never POST Echo360's `last-played-to-seconds`: an embed launch already records a view under the student's name, and Oculus reports no playback.
- Every sign-in by a person must end in `auth::session_established` (`session_mark(true)`) — the startup probe reads the flag first, and without it a valid session opens disconnected.
- keyd calls (`session_get`, `session_status`, `session_put`) can wait on the keychain prompt for 60 s: never from the main thread or a webview callback.

- `setCookies:completionHandler:` must get a real block — nil segfaults the app seconds later from a WebKit-only stack.
- WebView2 cookie reads must run on a worker thread, and queued writes/deletes must be read back before navigation or sign-out.
- WebKit drops an API-set cookie that would replace an HttpOnly one a server set, with no error. Seeding deletes same-named cookies on the host before writing host copies, and records the copies so capture can prefer a server's rotation.
- `/login/session_token` answers 403 to a cookie session; it wants an access token, which is disabled here.
- The data store's delegate setter is `set_delegate:`; `_setDelegate:` does not exist and throws.
- The navigation delegate's `_webCryptoMasterKeyForWebView:` misses service workers, which read WebKit's keychain item (and create it if absent); only the data store's delegate covers every IndexedDB.
- A wrong WebCrypto master key fails silently: IndexedDB `get` resolves `undefined`, the encrypted records stay unreadable. Answer keyd's key or nil, nothing else.
- WebKit holds the data store's delegate weakly, so the delegate lives for the process; and it checks each `webCryptoMasterKey:` handler is called exactly once.
- Ed's LTI redirect walk jars cookies per host, and Canvas's legs go through keyd, which attaches the cookie only to Canvas; it must never reach edstem.org.
- UniMelb's `/login` is a portal page, not its IdP — detection tries `/login/saml` after it, and UniMelb's profile keeps `/login/saml` as its login path.
