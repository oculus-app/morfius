/**
 * Every place Morfius sends anything, for onboarding's acknowledgment and
 * Settings → About & Licenses (docs/onboarding.md). There is no Morfius
 * server, account or telemetry; everything here is the student's own
 * university or a service they choose. Each statement is checked against the
 * code, so a claim with an exception names it. `README.md` ("Where your data
 * goes") says the same and changes with this list.
 */
export interface DataFlow {
  /** Who receives it. */
  service: string;
  /** The hosts, named so IT can recognise them. */
  hosts: string;
  /** What is sent. */
  what: string;
  /** When it is sent, and what turns it off. */
  when: string;
  /** The About table's row. Each must stay true against `what` and `when`. */
  brief: { service?: string; what: string; when: string; need: FlowNeed };
}

export type FlowNeed = "Required" | "Optional" | "To chat" | "Automatic";

export const DATA_FLOWS: readonly DataFlow[] = [
  {
    service: "Your university",
    hosts: "Its Canvas, Ed Discussion, Echo360 and sign-in pages",
    what: "Your own session and requests for your subjects' pages, files, threads and recordings. Canvas and Ed requests are paced. Requests Morfius makes itself carry your browser's name with “Morfius” added; pages you open in its built-in browser load as they would in any browser.",
    when: "Each sync, and when you open something from them. This is the setup itself, not an extra you turn on.",
    brief: { what: "Your sign-in session and requests for your subjects", when: "Every sync, and when you open something", need: "Required" },
  },
  {
    service: "MinerU cloud (in the PRC)",
    hosts: "mineru.net, cdn-mineru.openxlab.org.cn",
    what: "Every PDF, and each Office document as a PDF, with its file name, to turn it into text. MinerU's service is hosted in the PRC and gives no guarantee that uploads or results are deleted, and no data-processing or retention terms.",
    when: "Only if you choose the cloud parser in setup or Settings → Parsing and add a MinerU token. Until you choose a parser, nothing is parsed or sent. A local MinerU server keeps PDFs on this computer.",
    brief: { service: "MinerU cloud (PRC)", what: "Your PDFs and Office files, with their names", when: "If you choose it and add a token", need: "Optional" },
  },
  {
    service: "Voyage AI",
    hosts: "api.voyageai.com",
    what: "Pictures of your PDFs' pages, and your search questions, to search them. Voyage's terms give it a worldwide, perpetual, irrevocable licence to what you send, including to train its models, unless you opt out in your Voyage account (which needs a payment method on file).",
    when: "Only with a Voyage key, and only after you confirm that you have opted out. Until you confirm, nothing is sent.",
    brief: { what: "Page pictures and search questions", when: "With a key, after you confirm you opted out", need: "Optional" },
  },
  {
    service: "Groq",
    hosts: "api.groq.com",
    what: "Lecture audio and dictation recordings to transcribe, and dictated text to tidy.",
    when: "Only with a Groq key, when Groq is the engine you pick.",
    brief: { what: "Lecture and dictation audio, and dictated text", when: "With a key, when you pick it", need: "Optional" },
  },
  {
    service: "Your AI agent's provider",
    hosts: "Anthropic, OpenAI, Google, or the provider opencode uses",
    what: "Whatever the agent reads from your library to answer you. In Ed threads (titles, posts, replies) and Canvas announcements, a classmate's full name that the course lists, or an @mention of them, is replaced with Student 1, Student 2, … before the file is saved. Everything else is sent as it is: PDFs, slides, other pages and lecture transcripts are not scrubbed, and a first name on its own, or a name the course does not list, can remain.",
    when: "Each chat, under that provider's own terms.",
    brief: { what: "What the agent reads to answer you", when: "Each chat", need: "To chat" },
  },
  {
    service: "Calendar links you subscribe to",
    hosts: "The host of each .ics address you add (Google Calendar, Outlook, iCloud, …)",
    what: "A request for that calendar, which the address itself identifies. Nothing of yours is sent; Morfius only reads it.",
    when: "Only for links you add in Settings → Calendars, on each calendar sync and refresh.",
    brief: { service: "Calendar links", what: "A request to the link; nothing of yours", when: "Calendar sync and refresh", need: "Optional" },
  },
  {
    service: "YouTube and Vimeo",
    hosts: "www.youtube.com, vimeo.com (oEmbed)",
    what: "The address of a video embedded in a course page, to show its title and thumbnail.",
    when: "When a page with such a video is shown.",
    brief: { what: "The embedded video's address", when: "When a page shows one", need: "Automatic" },
  },
  {
    service: "Skill updates",
    hosts: "codeload.github.com",
    what: "Requests for the repositories of agent skills already installed on this computer.",
    when: "Only when you check for or apply skill updates in Settings.",
    brief: { what: "Requests for your skills' repositories", when: "When you check or update", need: "Optional" },
  },
  {
    service: "Remote MCP server and plugin icons",
    hosts: "The host of each remote MCP server or plugin listed in Settings",
    what: "A request for that site's favicon. Nothing of yours is uploaded.",
    when: "Only when you open Settings → Skills and MCP with remote servers or plugins configured.",
    brief: { service: "MCP and plugin icons", what: "A favicon request", when: "When you open Skills and MCP", need: "Automatic" },
  },
  {
    service: "Morfius updates",
    hosts: "github.com, and the GitHub hosts that serve release files",
    what: "A request for the latest release's update list. Nothing of yours is sent. An update itself is downloaded, and its signature checked, only when you press Install.",
    when: "At launch, and when you press Check for updates in Settings → About.",
    brief: { what: "A request for the update list", when: "At launch, and when you check", need: "Automatic" },
  },
  {
    service: "Downloads and update checks",
    hosts: "npm, Homebrew, the agents' own sites, Hugging Face, GitHub, LibreOffice",
    what: "Requests for agent CLIs, models (Whisper, narration, S1-mini) and LibreOffice. Nothing of yours is uploaded.",
    when: "When you install, update or download one.",
    brief: { what: "Requests for agents, models and LibreOffice", when: "When you install, update or download", need: "Optional" },
  },
];

/** The line that frames the list. */
export const NO_OCULUS_SERVER =
  "Morfius has no server, no account and no telemetry of its own. Your library is stored on this computer, and parts of it are sent to the services below when you use them.";

/** When each service on the list is reached, as the list frames it. */
export const WHEN_USED =
  "Your university is contacted on every sync. Voyage, MinerU cloud and Groq receive anything only once you add their key or choose them, your agent's provider whenever you chat, and the rest only when you use the feature that needs them.";

/** What onboarding asks the student to accept, beside the list. */
export const ACADEMIC_INTEGRITY =
  "Use Morfius within your university's rules: its IT and acceptable-use policies, and its academic-integrity rules on AI. The agent helps you study; work you submit must be your own, and where your subject asks, say how you used AI.";

/** Why the list matters for course materials, and whose call it is. */
export const COURSE_MATERIALS =
  "Many universities forbid uploading course materials to AI services. Morfius sends what you sync to the services above, so whether you may is your responsibility: check your university's rules before you sync.";

/** The age requirement, stated where it is acknowledged. */
export const AGE_REQUIREMENT = "You must be 18 or older to use Morfius.";

/** The terms Morfius comes under, as onboarding states them. */
export const TERMS =
  "Morfius is free software under the Apache License 2.0, provided as is, without warranty. Settings → About & Licenses has the full text and the third-party notices.";
