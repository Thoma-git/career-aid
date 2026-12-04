# 0004 — Zero cost first: search, job sources and releases

Status: accepted · 2026-12-04 · Research: [2026-12-tech-stack.md](../research/2026-12-tech-stack.md) · Amended by: [0011](0011-local-models-search-path-quotas.md)

## Context

The owner's rule: every feature should work at zero cost. Paid options are allowed only with a visible cost label. Where a free and open-source option exists, it comes first.

## Decision

**Web search**

- When a configured cloud provider supports built-in search, it is offered first as a one-click choice with its price (decision 0010). In v1 that covers Anthropic and OpenAI (decision 0011).
- The other sources, none preselected, are listed in this order (open source first, then by cost):

  | Source | Free allowance | Openness |
  | --- | --- | --- |
  | SearXNG, self-hosted | Free, no quota | Open source (it forwards queries to public search engines) |
  | Tavily | 1,000 credits a month, no card | Proprietary service |
  | Exa | $10 credit a month, no payment method | Proprietary service |
  | Brave | $5 credit a month, card required | Proprietary service |

- Each source shows a cost label and an openness label.
- The company watchlist (decision 0009) finds new postings at known companies without any search source.

- A free-quota source counts as zero-cost only because the app counts usage per key and month, across every profile that shares the key, and guards every search (decision 0011):
  - Scheduled runs stop at 90 % of the free quota, and the run log records why.
  - Any other search (on-demand search, salary estimate, interview prep) that would go past 90 % asks first and shows the price, e.g. "This goes beyond Brave's free credit: about $0.005 per search. Continue?"
  - For sources with a card on file, the app never goes past the free quota without asking.
- The app ships a ready SearXNG `settings.yml` with JSON output enabled. Public SearXNG instances are not used as a default.
- Run logs keep only the URLs actually fetched, not a search source's titles or snippets, because Brave's terms forbid storing results.
- Excluded: Google Custom Search (closing), Bing Search APIs (retired), DuckDuckGo (no API), Kagi (no free tier).

**Job sources**

- Structured data first, in this order:
  1. schema.org `JobPosting` JSON-LD in the page;
  2. public applicant-tracking-system feeds when a URL matches (Greenhouse, Lever, Ashby, Personio, Recruitee);
  3. Readability text and the model.
- This replaces "no site adapters in v1" (open question 11).
- The German Bundesagentur für Arbeit Jobsuche API waits until after v1.
- job-room.ch forbids crawling its job adverts in robots.txt. A link the user pastes still works through the capture window.

**Commute and salary**

- Commute uses three sources, in this order:
  1. transport.opendata.ch in Switzerland, with caching and the attribution "Timetable data: opentransportdata.swiss";
  2. Transitous elsewhere (free for open-source projects; requires attribution and a contact in the User-Agent, for which the app uses the project URL, never the user's email);
  3. a model estimate labelled "estimate".
- Salary: Salarium has no public API. The app links to it and lets the user enter the result as a source.

**Releases**

- Unsigned installers, with README instructions per OS.
- No code signing, free or paid (decision 0010).
- CI uses GitHub-hosted runners, which are free for public repositories.
- The project stays on GitHub for CI and releases. Codeberg/Forgejo (open source) was considered, but it has no free macOS or Windows build machines.
- The app itself uses GitHub only for the opt-in update notice, which checks the latest GitHub Release. There is no auto-update (decision 0011).

## Consequences

- Searching needs either a free account with a search service or a self-hosted SearXNG. One free tier covers one or two weekday saved searches, about 130–330 queries a month.
- On unsigned macOS, notifications and login items degrade (see 0001). In-app fallbacks are the primary experience there.
- Prices, quotas and terms change, so labels carry the date they were checked.
