# Persona: Jane Doe

Jane Doe is the one fictional user that every design, demo, screenshot, test and eval uses (spec §16). Design steps (D.3–D.8) fill their screens with her data; `examples/jane-doe/` (M0 onwards) and `examples/jane-doe-cv.pdf` (M1) turn this page into files. Change her here first, then in the data.

She is kept slim on purpose: enough to make screens realistic and to exercise the spec's harder cases, not a biography.

## Who she is

| | |
| --- | --- |
| Name | Jane Doe, 25 (born May 2001) |
| Lives in | Lucerne, Switzerland |
| Studies | MSc Computer Science, Universität Reusstal (Lucerne), 3rd of 4 semesters, expected end July 2027 |
| Works | Teaching assistant, 20 %, at her university |
| Looking for | Working-student roles at 40–60 % in software engineering and data, starting February 2027, ideally a role she can continue at 100 % after the master's |
| Languages | German (native), English (C1), French (B1) |
| Nationality | German, Swiss B permit (EU/EFTA) — exercises the permit field and the eligibility filter (spec §8) |
| UI and documents | App in English; CVs and letters in both German (de-CH preset) and English (en-CH) |

**Her situation.** Studies take most of her week, so the search happens in short gaps: ten minutes between lectures, an evening session for a letter. She applies to around three jobs a week, loses track of which CV went where, and dreads rewriting the same letter. She is technical and quick on the keyboard, but she is not interested in configuring tools.

**What she needs from the app** (maps to principles in [`principles.md`](principles.md)):

1. See at a glance what needs her today and what she is waiting for (Home, Tracker).
2. Decide fast whether a posting is worth it, with reasons she can trust (Inbox, fit explanation; principle 4).
3. Get a tailored CV and letter that never invent facts she can't defend in an interview (principle 1).
4. Know that her CV and transcripts stay on her laptop unless she chooses otherwise (principle 2).

**How she uses it.** A 14" laptop, often with the app in half the screen next to a browser; an external monitor at the university. Dark mode in the evening. Ctrl K and the Inbox shortcuts once she has learnt them.

## Background (master profile)

Dates are fixed so that screenshots and tests stay stable; "today" in demos is December 2026.

**Education**

- MSc Computer Science, Universität Reusstal, Lucerne · Sept 2025 – expected July 2027 · courses include Statistical Learning, Data Engineering, Distributed Systems, Applied Statistics (the statistics courses matter for the tailoring example in spec §10).
- BSc Computer Science, Hochschule Aaregg, Bern · Sept 2021 – July 2024 · grade 5.2 / 6 · thesis "Predicting bus delays from open timetable data".

**Experience**

- Teaching assistant, Applied Statistics, Universität Reusstal · Feb 2026 – now · 20 % · `teaching-assistant`.
- Software engineering intern, Quellwerk Software AG, Bern · Aug 2024 – June 2025 · 100 % · `internship` · full-stack work on an internal booking tool (TypeScript, React, PostgreSQL).
- Working student, IT support, Hochschule Aaregg · Sept 2022 – July 2024 · 30 % · `working-student`.

**Projects**

- *Transit delay dashboard* — Python, pandas, scikit-learn, Streamlit; continues the bachelor thesis. Work sample (`isWorkSample: true`).
- *Climbing gym booking app* — TypeScript, React, Node; a side project used by a small fictional club.

**Skills.** Python, TypeScript, SQL, React, Node, pandas, scikit-learn, Docker, Git, Linux; methods: regression, A/B testing, CI. **No R, on purpose:** the tailoring rules must never claim it (spec §10 example), so tests can check that.

**Other.** One certificate (Cambridge C1 Advanced), one award (best bachelor thesis prize of her department), one reference who may be listed and one only on request, interests in bouldering and cycling.

## What she looks for (criteria)

- Roles: software engineer, data engineer, data analyst, ML engineer. Seniority: student, intern.
- Workload 40–60 %; up to 80 % for a strong fit (`strongFitMaxPercent: 80`), so a full-time posting still fails the workload filter.
- Origin "Luzern, Pilatusplatz" (a real stop near her home), at most 60 min by public transport; hybrid OK.
- Minimum CHF 30 per hour (actual). Earliest start 1 February 2027.
- Prefers public sector, transport, health; avoids gambling and arms.
- Free text: "A working-student role where I can write production code or real analyses, not only tickets, with the option to stay at 100 % after my master's in summer 2027."

## Fictional data rules

The repository is public (spec §16), so every value here and in `examples/jane-doe/` must be clearly fictional. The privacy guard (M0.3) allows exactly these patterns.

| Kind | Rule | Jane's values |
| --- | --- | --- |
| Email | `example.com`, `example.org` or a subdomain of them (RFC 2606) | `jane.doe@example.com`; employers `hr@quellwerk.example.com`; references `anna.beispiel@reusstal.example.com`, `marco.muster@quellwerk.example.com` |
| Phone | UK Ofcom drama range `+44 7700 900000`–`900999`; Switzerland has no reserved range | `+44 7700 900461`; references `900462` (Beispiel) and `900463` (Muster); employers use other numbers in the same range |
| URLs | Hosts under `example.com` only; no real GitHub or LinkedIn accounts | `https://git.example.com/janedoe`, `https://janedoe.example.com` |
| Address | Real street and postal code, so commute routing works (spec §8, transport.opendata.ch); invented house number | Pilatusstrasse 12, 6003 Luzern |
| Commute origin | A real public-transport stop, not the home address | Luzern, Pilatusplatz (station id 8573022; about 31 min to Zug, checked 2026-12-08) |
| People | Placeholder surnames (Muster, Beispiel, Doe) | Prof. Dr. Anna Beispiel (reference), Marco Muster (Quellwerk) |
| Organisations | Invented names, checked against a web search before first use; rename on any real match | Universität Reusstal, Hochschule Aaregg, Quellwerk Software AG; job postings: see below |
| Photo | No photo of a real person and no realistic generated face; a neutral illustrated avatar (D.8) | `profile/photo.png` (placeholder) |
| Documents | Fictional PDFs made from these facts only (transcripts, Arbeitszeugnisse, certificates) | Created with `examples/jane-doe/` |

**Employers for postings.** The 12 example jobs (spec §16) use invented employers in real towns (Lucerne, Zug, Zurich, Bern), each with a real nearby stop, so commute times are real. Never a real organisation, even a public office: a fictional posting must not put words in a real employer's mouth. Together they cover the evaluation cases: an invented public statistics office in Zug, *Statistikamt Zentralschweiz* (the statistics-heavy role from spec §10), an insurer, a transport company, a health-tech start-up, a hybrid role in Zurich (commute edge case), a full-time role (workload filter), and one that requires French C1 (language filter fails). Names are chosen when the jobs are written (M1–M3) and added to the table above.

**Employers used so far.** The D.6 wireframes needed names before M1, so these are taken; each was checked with a web search on 2026-12-08 and has no exact real match. The M1–M3 jobs reuse them where the case fits.

| Employer | Town | Case in the wireframes |
| --- | --- | --- |
| Statistikamt Zentralschweiz | Zug | Statistics-heavy working-student role (spec §10 example) |
| Alpenlinie Verkehrsbetriebe | Lucerne | Transport company, working student 50 % |
| Limmatgrund Gesundheitsdaten AG | Zurich | Hybrid data role, 60–80 % (commute edge case) |
| Rigi Versicherungen | Lucerne | Insurer; full-time role and a data internship |
| Brünigmed Health | Bern | Health-tech start-up, not yet evaluated |
| Seetal Logistik | Lucerne | Submitted application waiting for an answer |
