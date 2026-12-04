# 0009 — Company watchlist: find jobs without a search engine

Status: accepted · 2026-12-04 · Related: [0004](0004-zero-cost-sources-and-releases.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

Every web-search source is either a proprietary service (Tavily, Exa, Brave, the providers' built-in search) or SearXNG. SearXNG is open source, but it forwards queries to proprietary engines. The owner prefers free and open-source options.

Many employers publish their postings through public applicant-tracking-system (ATS) feeds or schema.org `JobPosting` JSON-LD. The app already reads both (decision 0004).

## Decision

- Add a fourth intake channel, the **company watchlist** (spec section 7, Channel D), in M6.
- Entries live in `searches/watchlist.yaml`, which the user can edit by hand. It holds one schedule for the whole watchlist (default: weekdays, once a day) and, for each company:
  - the company name;
  - a careers-page or job-board URL;
  - the detected source: an ATS feed (kind + URL), a JSON-LD page, or the page text.
- Run state (the last-checked time and the page-text hash per company) lives in `searches/watchlist-state.json`, so checks never rewrite the hand-edited file (decision 0011).
- Each check lists the company's current postings. Only new ones enter the shared pipeline.
- A page without a feed or JSON-LD goes back to the model (the fast-tier `job-list-extract` skill) only when the hash of its readable text changes.
- The fair-use rules for automated fetching apply: public pages only, at most 1 request per second per host, `robots.txt` respected, and the `career-aid` user-agent token.
- Suggestions come from `criteria.companies.prefer` and from a **Watch this company** action on any job.

## Consequences

- Users can get scheduled recommendations with no search account, no search quota and no third-party search service.
- The watchlist only finds jobs at companies the user already knows. Web search remains the way to discover new employers.
- M6 grows by one channel, one skill (`job-list-extract`) and two data files.
