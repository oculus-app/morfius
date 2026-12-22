# Research formats and recipes

The Research page parses `sources.md`, `supervision.md`, `references.bib` and
the citations in `review.md` and `Drafts/`. Keep those shapes exactly.

## `sources.md`

A title line, then **one** GitHub table with exactly these columns in this
order. The page parses it and rewrites Status in place, so keep one row per
line, escape a `|` inside a cell as `\|`, and leave a cell empty rather than
writing `-` or `n/a`.

```markdown
# Sources

| Key | Title | Authors | Year | Venue | Link | Status | Found via | Verified | Note |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| vaswani2017attention | Attention Is All You Need | Vaswani, Shazeer, Parmar et al. | 2017 | NeurIPS | https://doi.org/10.48550/arXiv.1706.03762 | included | search: transformer self-attention | yes | Introduces the Transformer |
| lewis2020rag | Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks | Lewis, Perez, Piktus et al. | 2020 | NeurIPS | https://arxiv.org/abs/2005.11401 | candidate | forward: vaswani2017attention | yes | suggest include: C1, C2 |
```

- **Key**: first author's family name, year, first content word of the
  title, lowercase ASCII (`smith2021graph`); add `b`, `c` for a clash. It is
  the PDF's name (`Sources/<key>.pdf`), the note's (`notes/<key>.md`), the
  BibTeX key and the citation key (`[@smith2021graph]`).
- **Authors**: up to three family names then `et al.`
- **Venue**: the published venue when there is one, `arXiv` otherwise.
- **Link**: the DOI as `https://doi.org/…` when there is one, else the arXiv
  abstract page, else the publisher's page.
- **Status**: `candidate`, `included` or `excluded`, nothing else.
- **Verified**: `yes` or `no`.

## `brief.md`

The app writes it at creation. Keep the frontmatter keys; fill and refine the
headings under it, adding Extraction fields.

```markdown
---
question: How do retrieval-augmented models reduce hallucination in QA?
kind: literature-review
created: 2026-12-18
---

# <Topic>

## Question
## Why it matters
## Perspectives
## Key concepts and search terms
## Inclusion criteria
- C1: …
## Exclusion criteria
- E1: …
## Time window and sources
## Extraction fields
## What the student already knows
```

`kind` is `literature-review`, `research-project` or `field-survey`.

## `supervision.md`

Sections in this order, `##` headings with these names. The page shows the
Focus, open actions (it ticks their boxes), milestones, open risks, decisions
and the newest check-in's first line.

```markdown
# Supervision

## Focus

One short paragraph: what matters most right now, and why.

## Milestones

| Due | Milestone | Status |
| --- | --- | --- |
| 2027-01-15 | Ablation results on dev | open |

## Actions

- [ ] Label the 50 calibration pairs — due 2027-01-08
- [x] Read the two pooling-bias papers — due 2026-12-20

## Risks

| Risk | Severity | Mitigation | Status |
| --- | --- | --- | --- |
| Dev split too small to show a per-type effect | high | Pool the types for the gate, or add 40 questions | open |

## Decisions

| Date | Decision | Why | Evidence |
| --- | --- | --- | --- |
| 2026-12-18 | Keep the test split sealed until the final configuration | Pre-registered protocol | Project/phase3-spec.md |

## Check-ins

### 2026-12-18

One-sentence summary first: this line is what the page shows.

- Done: …
- Feedback: …
- Agreed: …
```

- An action is one `- [ ]` line; its due date is ` — due YYYY-MM-DD` at the
  end. Tick it `[x]`, never delete it.
- Milestone Status: `open`, `done` or `dropped`. Risk Severity: `high`,
  `medium` or `low`; Status: `open`, `mitigated`, `accepted` or `closed`.
- Dates are `YYYY-MM-DD`. Check-ins newest first.

## Citing, drafts and `references.bib`

Writing is Markdown with pandoc's citations: `[@key]`, `[@key, p. 4]`,
`[see @a; @b, pp. 3-5]`, or `@key` in running text ("@smith2021graph
shows…"). A key is a `sources.md` Key. The page checks each one: not in the
table, not verified, excluded, not screened, or missing from
`references.bib`.

`references.bib` holds one entry per verified source, its key set to the
row's Key. Fetch the entry; never type one:

- **DBLP** (computer science): the record's `.bib`,
  `https://dblp.org/rec/<dblp key>.bib`.
- **A DOI** (any field; arXiv's are `10.48550/arXiv.<id>`):
  `curl -sL -H "Accept: application/x-bibtex" https://doi.org/<doi>`.

Then replace the key on its first line (`@inproceedings{DBLP:conf/…,` →
`@inproceedings{smith2021graph,`) and append it. One entry per key: replace
an older entry rather than adding a second.

`Drafts/` are the student's: `Drafts/<Title>.md`, any structure. To export
one when asked, and only if `pandoc` is installed (`which pandoc`; if not,
tell the student `brew install pandoc` rather than installing it):

```sh
pandoc "Drafts/<Title>.md" --citeproc --bibliography references.bib -o "Drafts/<Title>.docx"
pandoc "Drafts/<Title>.md" --natbib --bibliography references.bib -s -o "Drafts/<Title>.tex"
```

## `notes/<key>.md`

```markdown
# <Title> (<Year>)

**Citation:** Authors, Title, Venue, Year. <Link>
**Read from:** full text, pages 1–14 | abstract only

## Question and claim
## Method
## Setup
- Task, data (size, source, split), metrics, baselines (p. 5)
## Findings
- … (p. 6)
## Limitations and threats
- … (stated by the authors, p. 12) / (my reading)
- Leakage, contamination, weak baselines, no significance test, small eval: say which apply
## Compute and artefacts
- Model sizes, hardware, code, data and licence links
## Relevance to our question
## Quotes worth keeping
> "…" (p. 4)
```

For a paper without experiments, leave out Setup and Compute and artefacts.

## `results.md`

Numbers papers report, one per row, so they can be compared and cited:

```markdown
| Key | Dataset | Split | Metric | Value | Setting | Page |
| --- | --- | --- | --- | --- | --- | --- |
| smith2021graph | SciFact | test | nDCG@10 | 0.712 | BM25 + cross-encoder rerank, top 100 | 7 |
```

Copy the value as printed; a setting that differs from another row's makes
them incomparable, so say it.

## `log.md`

One line per search, newest last:

```markdown
| Date | Database | Query | Hits | Added |
| --- | --- | --- | --- | --- |
| 2026-12-18 | OpenAlex | "retrieval augmented" AND hallucination, 2020– | 412 | 9 |
```

A check for new papers logs as `radar` in Database, with the date it searched
from in Query.

## `meetings/<YYYY-MM-DD>.md`

```markdown
# Meeting, <YYYY-MM-DD>

## Since last time
## Results
- <number> (<Project/ file>)
## Decisions needed
1. <question>: options …; I recommend …
## Questions
## Next
```

## Databases

All free and keyless. Use your web fetch tool or `curl -s`; on a 429 wait
and retry fewer requests, don't hammer. Never add the student's email or
name to a request.

- **DBLP** (computer science, venue-accurate):
  `https://dblp.org/search/publ/api?q=<q>&format=json&h=30` — each hit's
  `info` has `title`, `authors`, `venue`, `year`, `type`, `key`, `doi`, `ee`.
  A `journals/corr/…` key is the arXiv (CoRR) record; prefer the venue record
  for the same title.
- **OpenAlex** (broad, every field):
  `https://api.openalex.org/works?search=<q>&per-page=25&filter=from_publication_date:2020-01-01&select=id,doi,title,publication_year,authorships,primary_location,cited_by_count,open_access,referenced_works`
  — forward snowball: `filter=cites:<W id>`; backward: the `referenced_works`
  ids, fetched with `filter=openalex:W1|W2|…`. The abstract is
  `abstract_inverted_index` (word → positions) on a single work.
- **Semantic Scholar** (strong in CS and biomedicine):
  `https://api.semanticscholar.org/graph/v1/paper/search?query=<q>&limit=20&fields=title,year,authors,venue,externalIds,citationCount,abstract,openAccessPdf`
  — one paper by id: `/graph/v1/paper/arXiv:<id>` or `/paper/DOI:<doi>`;
  snowball with `/graph/v1/paper/<id>/references` and `/citations`
  (`?fields=title,year,externalIds`); since a date:
  `&publicationDateOrYear=2026-06-01:`. Its shared pool rate-limits hard:
  space requests a second or more apart.
- **arXiv** (CS, maths, physics, stats preprints):
  `http://export.arxiv.org/api/query?search_query=all:<q>&max_results=20&sortBy=relevance`
  (Atom XML; `sortBy=submittedDate` for the newest); the PDF is
  `https://arxiv.org/pdf/<id>`.
- **Crossref** (verification and DOIs):
  `https://api.crossref.org/works/<doi>` resolves one;
  `https://api.crossref.org/works?query.bibliographic=<title>&rows=3` finds a
  DOI for a title.
- **OpenReview** (reviews of ICLR, NeurIPS and other venues):
  `https://api2.openreview.net/notes?forum=<forum id>` — the reviews are a
  paper's strongest critiques; cite the paper, quote a review only as "a
  reviewer noted".

## Verifying a row

1. With a DOI: Crossref `works/<doi>` (or OpenAlex `works/doi:<doi>`) answers,
   and its title matches the row's (ignoring case and punctuation) and its
   first author's family name matches.
2. With a DBLP key: its record has the same title and first author.
3. With an arXiv id: the arXiv API returns that id with the same title.
4. With none: a DBLP or Crossref search returns the title as its top hit;
   take its DOI into the row.
5. Otherwise `Verified: no`, and say in `Note` what was tried.

Then add its BibTeX to `references.bib`.

## Checking for new papers

Take the queries in `log.md`, newest first, and the date of the last `radar`
line (or the last search). Re-run the best of them restricted to work since
then: OpenAlex `filter=from_publication_date:<date>`, Semantic Scholar
`publicationDateOrYear=<date>:`, arXiv sorted by `submittedDate`. Add new
papers as candidates with `Found via` `radar <today>`, then log the check.

## Downloading a PDF

Only open-access copies: arXiv, OpenAlex's `open_access.oa_url` or Semantic
Scholar's `openAccessPdf.url`. Save to `Sources/<key>.pdf` with
`curl -sL -o`; check the file starts with `%PDF` and delete it if not (a
paywall page is HTML). Never use a shadow library.
