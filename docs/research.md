# Research

A research topic is a folder of the student's own, `Research/<Topic>/` at the
library's top, worked through by a chat agent following the `morfius-research`
skill. The agent plays two roles: a research agent that runs the literature
stages (scope, search, screen, read, synthesize, write), and a supervisor that
checks in, keeps a focus, milestones, actions, risks and decisions, critiques
the method and the drafts, and prepares meeting briefs. The Research section
reads the folder's files and starts the agent's chats; it stores nothing of
its own.

## Where

| Piece | Location |
| --- | --- |
| Routes: the index and one topic | `app/src/routes.tsx` (`research`), `app/src/layouts/ResearchLayout.tsx` |
| Paths, folder names, hrefs | `app/src/lib/research/paths.ts` |
| Markdown tables: read by header, one row rewritten | `app/src/lib/research/table.ts` |
| `sources.md`: parse, counts, the Status rewrite | `app/src/lib/research/ledger.ts` |
| `supervision.md`: parse, ticking an action, dates | `app/src/lib/research/supervision.ts` |
| Citations in drafts, `references.bib` keys, the check | `app/src/lib/research/citations.ts` |
| `brief.md`: the new topic's text, its frontmatter | `app/src/lib/research/brief.ts` |
| Stages from the files, their chat prompts | `app/src/lib/research/stages.ts` |
| The supervisor's and the writing tools' prompts | `app/src/lib/research/prompts.ts` |
| Listing, loading and creating topics and drafts; writing a Status or an action; adding files | `app/src/lib/research/topics.ts`, `app/src/stores/research/researchStore.ts` |
| The chat beside the page | `app/src/hooks/research/useResearchChat.ts` |
| Pages | `app/src/pages/research/` (`ResearchIndexPage.tsx`, `TopicPage.tsx`) |
| The four views and their parts | `app/src/components/research/views/`, `app/src/components/research/supervisor/`, `app/src/components/research/` |
| The agent's skill: stages, formats, supervision | `app/src-tauri/templates/skills/morfius-research/` (`SKILL.md`, `reference.md`, `supervisor.md`), listed in `agents::docs::SKILLS` |
| Tests | `app/tests/lib/research/` |

## A topic is a folder, so it needs no table

Making a topic (`createTopic`) is Drive's `create_folder` for `Research/`,
the topic and its `Sources/`, then `create_document` and `write_document` for
`brief.md` and an empty `sources.md`. Everything else follows from the
folder being among the student's own files
([architecture.md](./architecture.md#one-module-owns-every-path-shape-in-the-library)):

- Drive lists it, and moving, renaming or deleting it there is the only way
  to do those things; the Research page shows "This topic's folder is gone"
  for a topic that has moved.
- Files added through the page are ordinary uploads: Add PDFs puts them in
  `Sources/`, Add files in `Project/`, and a Finder drop on the page sends
  PDFs to `Sources/` and anything else to `Project/` (`dropFolder`). Both
  folders are made on first use. PDFs are parsed, embedded, and found by
  `morfius search --in Research/<Topic>/`
  ([harness.md](./harness.md#every-thread-runs-from-agents-it-writes-there-and-in-the-students-own-files)).
  The page asks for a reconcile of the top level when it opens, so a PDF an
  agent wrote gets its row.
- New draft is `create_document` in `Drafts/`, which steps a taken title
  aside; the draft opens beside the page.
- A chat agent may write anywhere in it without a request.

A taken topic name is refused, not stepped aside, so two topics never share
a title; the folder name is the topic's title and its tab's (`tabInfo` reads
it from the path).

Folders the student fills are capitalised (`Sources/`, `Project/`,
`Drafts/`); the agent's are not (`notes/`, `meetings/`). `Project/` holds the
student's own project files (specs, progress notes, run summaries, report
drafts, a repository digest): the supervisor's context, never a source. The
work itself, its data and its code stay wherever the student runs them.

## The files have one shape the page and the skill share

`morfius-research`'s `reference.md` is the contract; the page parses only:

- `brief.md`'s frontmatter (`question`, `kind`, `created`). Scope counts as
  done once any heading other than Question and What the student already
  knows has text under it.
- `sources.md`'s first table, its columns found by header name. Status is
  `candidate`, `included` or `excluded`; anything else reads `candidate`.
- `supervision.md`'s `##` sections, found by name: Focus (its text),
  Milestones, Risks and Decisions (tables, columns by header name), Actions
  (`- [ ]` lines, a trailing `— due YYYY-MM-DD`) and Check-ins (`### <date>`
  entries, the first line of each as its summary). An unknown severity reads
  `medium`, an unknown status `open`.
- `references.bib`'s entry keys, and the citations in `review.md` and every
  `Drafts/**/*.md`.
- Which of `matrix.md`, `gaps.md`, `review.md`, `results.md` and `log.md`
  exist, how many `notes/*.md`, the files under `Project/` and
  `meetings/*.md`.
- `Sources/<key>.pdf` belongs to the row keyed `<key>`; a file no row names
  is listed under the table with a button asking the agent to catalogue it.

## The topic page is four views

`TopicPage` reads the folder once (`loadTopic`) and shows one of four views,
chosen by `?view=` so a restored tab or a link lands on the same one; the
bare path is the Overview. Each tab carries a count when something waits
there: open actions, papers to screen, citation problems, project files.

| View | What it shows | Its primary action |
| --- | --- | --- |
| Overview | The supervisor: focus, last check-in (called out after 7 days), actions, milestones, open risks, a line for each other view | Check in (Start supervision before `supervision.md` exists) |
| Literature | The six stages, the sources table with screening, PDFs no row names, the output files | The next stage |
| Writing | `review.md` and each draft with its citation check, `references.bib`'s state, included sources no draft cites | New draft |
| Project | `Project/` files, the decisions table, meeting briefs | Add files |

## Stages are derived, never stored

`topicStages` reads the six stages' states from the files on every load, so
an agent's write or the student's edit moves the tracker without any
bookkeeping. The first stage not done is ringed and offered as the
Literature view's primary button.

## The supervisor keeps its notebook in `supervision.md`

The skill's `supervisor.md` tells the agent how to run a check-in (ask what
was done, found and blocking; give the top concerns with fixes; agree 1–3
dated actions; update the notebook and add a dated entry), a next step, a
critique of method against a list of threats to validity for AI and ML work,
a draft review, citations for claims, a numbers check against `Project/`, and
a meeting brief written to `meetings/<date>.md`. The page only reads the
notebook, except for one write: ticking an action. `setActionDone` reads the
file again and rewrites that line's box (`withActionDone`), refusing when the
action is no longer on the line it was read from, as `setSourceStatus` does
for a Status.

## The student screens; the agent suggests

The skill tells the agent to write its include/exclude suggestion and the
criterion behind it in a row's Note and to leave Status alone unless asked.
The page's Status menu is the student's: `setSourceStatus` reads the file
again, rewrites that row's Status cell only (`withStatus`), and refuses when
the row is no longer on the line it was read from, since the agent may have
rewritten the table meanwhile. Each verified row carries a check mark;
`Verified: yes` means the DOI, DBLP record or arXiv id resolved to the same
title.

## Citations are pandoc's, checked on every load

Writing cites in pandoc's syntax (`[@key, p. 4]`, `[@a; @b]`, a narrative
`@key`) so a draft converts with `pandoc --citeproc --bibliography
references.bib`. `checkDraft` holds every cited key against `sources.md`,
the notes and `references.bib`, and reports, worst first: not in the table
(with the nearest key, which catches a typo), not verified, excluded, not
screened, no BibTeX entry. Without a `references.bib` the last is not
reported per citation; the Writing view says the file is missing instead. An
included source cited with no reading note is listed apart, as a claim to
hold against the paper. The agent fetches BibTeX from DBLP or the DOI, never
writes it, and sets its key to the row's.

## Every ask starts a chat beside the page

A stage card, a supervisor button, a draft's tools, Add by link, Check for
new papers and Ask the agent open a new General chat in the side panel
(`openBeside`) holding the `/morfius-research` skill chip and the prompt,
unsent, with the topic's folder (or the draft) as a backticked path the
composer draws as a mention. The topic page stays in view: while any agent
turn runs it reads the folder every 4 s, and once more when the turn ends.

## Gotchas

- `sources.md` is one table, one row per line: a row wrapped over two lines
  ends the table there. The same holds for `supervision.md`'s tables.
- The skill's `reference.md` and the parsers must agree on column names,
  section names and status words (`ledger.ts`, `supervision.ts`); change both
  or neither.
- A citation key is pandoc's: it starts with a letter, digit or `_`, and
  trailing punctuation is not part of it. An `@` inside a word (an email), a
  link's text or a URL is not a citation, nor is anything in code or an HTML
  comment.
- Prompts name the folder with a trailing `/` inside backticks
  (`` `Research/X/` ``); text after the closing backtick isn't part of the
  mention.
