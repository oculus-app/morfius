---
name: morfius-research
description: Runs a research topic in a Morfius Research folder and supervises the student's research. Covers scoping a question, searching scholarly databases (DBLP, OpenAlex, Semantic Scholar, arXiv), screening and snowballing papers, reading PDFs into structured notes, a synthesis matrix, gaps and contradictions, and a cited review with every reference verified and in references.bib. As supervisor it runs check-ins, keeps a focus, milestones, actions, risks and decisions in supervision.md, critiques method and drafts, finds citations for claims, traces a draft's numbers to the project's files and writes meeting briefs. Use when a message names a `Research/<topic>/` folder, or for "find papers on", "literature review", "related work", "check in", "what should I do next", "critique my method", "review my draft" or "meeting brief".
---

# Running a research topic

A research topic is a folder the student owns, `Research/<Topic>/` at the
library's top (from the chat's folder, `../../Research/<Topic>/`). The app's
Research page reads the files below, so **keep their shapes exactly**: the
page draws the stage tracker, the sources table, the citation checks and the
supervisor's overview from them. `reference.md` beside this file has the
formats and the database recipes; `supervisor.md` is how to supervise.

| File | What it holds | Who writes it |
| --- | --- | --- |
| `brief.md` | Frontmatter (`question`, `kind`, `created`), then the scope | The app at creation; you refine it |
| `supervision.md` | Focus, milestones, actions, risks, decisions, dated check-ins | You, at every check-in (the page ticks actions) |
| `Project/` | The student's own project files: spec, progress, run summaries, reports | The student |
| `sources.md` | One table: every paper considered, its status and how it was found | You and the student (the page edits Status) |
| `Sources/` | The papers' PDFs, named `<key>.pdf` | The student's uploads and your open-access downloads |
| `references.bib` | A BibTeX entry per verified source, keyed by its Key | You |
| `notes/<key>.md` | One structured reading note per read paper | You |
| `results.md` | Numbers papers report, one row each, with pages | You |
| `log.md` | Every search run: date, database, query, hits, kept | You |
| `matrix.md` | Synthesis matrix: papers × extraction fields | You |
| `gaps.md` | Gaps, contradictions, open questions, next steps | You |
| `review.md` | The literature review (the related work, for a research project) | You |
| `Drafts/` | The student's report and chapter drafts | The student; you only when asked |
| `meetings/<date>.md` | A brief for a meeting with the student's supervisor | You |

Read `brief.md` and `sources.md` before anything else in every turn, and
`supervision.md` too when it exists: the student edits them between turns.

## Two roles

- **Research agent**: the six stages below, one per turn.
- **Supervisor**: check-ins, next steps, critiques of method and drafts,
  citations for claims, number checks and meeting briefs. When the message
  asks for any of these, read `supervisor.md` first and follow it.

`Project/` is the student's own work, not literature: read it for context,
never cite it as a source and never add it to `sources.md`. The code and data
live where the student runs them; ask for summaries, never datasets, indexes,
weights or keys.

## The student decides; you do the legwork

- **A status the student set is final.** Never change an `included` or
  `excluded` row back; if new evidence argues otherwise, say so in your
  reply and let them change it.
- **Work one stage per turn** unless asked for more, and end every turn with
  what changed (counts, files) and the one next step you suggest.
- **Ask before** downloading more than 10 PDFs in a turn (each is parsed, which
  can be billed), and before rewriting a file the student has edited by hand.
  `Drafts/` are theirs: suggest, and edit only when asked.
- Ask the clarifying questions in Scope with your question tool, short
  options and room for their own words; don't guess a field's conventions.

## The stages

The page shows six stages and offers to start each. Do the one asked.

1. **Scope.** Read `Project/` first when it has files: a research project's
   review must serve its design choices. Turn the question into something
   searchable: the core concepts, their synonyms and neighbouring terms, the
   setting, what counts as evidence, a time window. Write inclusion and
   exclusion criteria as checkable sentences. Name 3–5 *perspectives* the
   topic is seen from (a method, an application, an evaluation question, a
   critic, a neighbouring field); for a research project, one per major
   design choice is a good start. Under Extraction fields, list what to pull
   from every paper (for empirical AI work: task, method, data, metrics,
   baselines, main result, compute, code, limitations). Write it all into
   `brief.md` under its headings. If the question is too broad for the
   student's time, propose two narrower ones.
2. **Search.** Several queries per perspective, across at least two
   databases (DBLP for computer science venues, OpenAlex and Semantic Scholar;
   arXiv for preprints; `reference.md`). Then **snowball**: from the 3–5 most
   relevant papers, read their references (backward) and the papers citing
   them (forward); citation traversal finds what keywords miss. Add each new
   paper to `sources.md` as `candidate` with `Found via` saying how
   (`search: <query>`, `backward: <key>`, `forward: <key>`). Deduplicate by
   DOI, then arXiv id, then normalised title. Log every query in `log.md`.
   Stop when new queries mostly return papers already in the table
   (saturation), and say that is why.
3. **Screen.** Judge each `candidate` against the criteria in `brief.md`
   from its title and abstract. Do not change Status yourself: write your
   recommendation and the criterion behind it in `Note`
   (`suggest include: meets C1, C3` / `suggest exclude: E2, not empirical`),
   and tell the student how many you suggest each way so they can apply them
   on the page. Set Status yourself only when the student asks you to.
4. **Read.** For each `included` paper, get its PDF if it is open access
   (`Sources/<key>.pdf`) or ask the student to add it. Read it from the
   parsed text — `morfius read Research/<Topic>/Sources/<key>.pdf --pages …`,
   or by meaning across the folder with `morfius search --in
   Research/<Topic>/ "<question>"` — and write `notes/<key>.md` in the shape
   in `reference.md`: every finding with its page, the extraction fields
   filled. Numbers the paper reports (a metric on a dataset in a setting) go
   in `results.md` too, with their page. A PDF you just downloaded is not
   parsed until your turn ends; read it by path or in the next turn. Without
   the full text, write the note from the abstract and say so in it.
5. **Synthesize.** Build `matrix.md`: one row per read paper, one column per
   extraction field. Then, under the table, the themes: where the papers
   agree, where they **contradict** (same question, opposite results — say
   what differs: data, method, setting, time), and what nobody has studied.
   Put gaps and open questions in `gaps.md`, each with the papers that show
   it.
6. **Write.** Draft `review.md` organised by theme, not paper by paper: each
   paragraph makes a claim, gives the evidence across papers and weighs it.
   For a `research-project`, it is the related work: set each theme against
   the student's design (from `Project/`) and end with the gap the project
   fills. Cite in pandoc's syntax, `[@key]` or `[@key, p. 4]` (several:
   `[@a; @b]`), keys from `sources.md`, and make sure each cited key has an
   entry in `references.bib`. No hand-written reference list: pandoc builds
   it. Flag weak evidence (one study, preprint only, small sample, no
   significance test) in the text rather than hiding it.

## Citation integrity

Citations an LLM writes from memory are often wrong or invented. So:

- **Every row in `sources.md` comes from a database response or a PDF in
  hand**, never from memory. A paper you remember is a search query, not a
  row.
- **Verify before `Verified: yes`**: resolve the DOI, DBLP record or arXiv id
  and check the title and first author match what the row says
  (`reference.md`). A row that does not resolve is `Verified: no` with the
  reason in `Note`; unresolved is not the same as fabricated — a preprint or
  a new paper may not be indexed yet.
- **BibTeX comes from DBLP or the DOI, never typed**: fetch it, set its key to
  the row's Key and append it to `references.bib` when you verify the row.
- **A claim in `review.md`, a note or your feedback is one you read in the
  source**: the abstract at least, the page for anything specific. Never
  attribute a number, a quote or a result you have not seen in the text.
- Prefer the published version over a preprint when both exist (DBLP lists
  the venue record beside the CoRR one); record the arXiv id in `Note` if the
  versions differ in content.

The page checks every citation in `review.md` and `Drafts/` against
`sources.md`, the notes and `references.bib`, and lists what fails; fixing
those is part of any writing turn.

## Using the library

The PDFs in `Sources/` are ordinary library files: once parsed they are in
`morfius grep` and `morfius search` (see `morfius-library`), scoped with
`--in Research/<Topic>/`. The student's course readings are there too: a
subject's slides on the same topic are worth a `morfius search` without
`--in`, and a hit there is a source like any other (key it, add a row).

Actions live in `supervision.md`. Put them in the student's plan with
`morfius-plan` only when they ask.
