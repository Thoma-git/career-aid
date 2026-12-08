# Design brief and principles

Read this before any design or UI step (D.2 onwards, M0.8 onwards). The visual direction is in [`direction.md`](direction.md); tokens and components follow in D.4 and D.5.

## Brief

**What it is.** career-aid is a local-first desktop app that runs one person's whole job search: master profile, finding and evaluating jobs, tailored CVs and letters, and tracking every application through its rounds (spec §2).

**Who it is for.** One person in the middle of a job search, often alongside studies or a job, in German and English (persona: Jane Doe, D.2). They open the app several times a week for a few minutes and now and then for a long session (tailoring a CV, preparing an interview).

**How it should feel.** A quiet, tidy desk. A job search is already stressful; the app should lower the pulse, not raise it. It answers three questions at a glance: *what needs me today, what is new, what am I waiting for.* Everything else is one click or one keystroke away.

**Constraints.**

- Desktop app (Electron) on Linux, macOS and Windows; layouts work from a half-screen window up to a large monitor.
- Light and dark themes from the start.
- German and English UI; Swiss conventions by default (spec §2, §15).
- WCAG AA, keyboard navigation for every screen, visible focus, labels on all controls (spec §16).
- All user data stays on the device unless the user chooses a cloud AI model (spec §2, decision 0011).

## Principles

Seven principles, in priority order: when two conflict, the higher one wins. Each has rules that design and code reviews can check.

### 1. AI drafts, you decide

Spec §2 makes "human in the loop" a MUST; the design makes it visible.

- AI output always arrives as a **proposal** (a diff, a draft, a suggestion list) that the user accepts, edits or rejects. Nothing AI-generated is saved as final without a user action.
- Generated text shows where its facts come from (the profile item or posting line); a claim without a source is flagged, never hidden.
- Review states are named, not implied: "Not reviewed", "Needs work", "Ready" (spec §10 readiness).
- The app never looks like it sends anything to an employer: no "Send" or "Apply" buttons, only "Mark as submitted".

### 2. Local-first trust is visible

The user should never wonder where their data goes.

- The shell shows the active AI provider and model, and a **Local only** badge when *Keep my data on this device* is on (spec §14, decision 0010).
- Any action that sends data off the device says so before it runs: what is sent, to whom, and roughly what it costs (`WhatWillBeSent`, `PrivacyLabel`, `CostLabel` in D.5). Local models carry "Stays on your computer".
- The data folder path is visible in the workspace switcher (decision 0013); the user always knows which folder they are working in.

### 3. Calm over busy

- One accent colour (indigo), used for the current item, primary actions and links, nowhere else. Warm colours (amber, red) are kept for things that really need action.
- Neutral grey surfaces, white cards, generous spacing; no gradients, no decorative illustrations in work screens, no badges for things that need no action.
- Each screen has one primary action at most. Secondary actions sit in menus or the command palette.
- Empty states explain what will appear and offer the one next step; they don't apologise or celebrate.
- Motion is short and functional (state changes, not decoration) and respects reduced-motion settings.

### 4. Every number is explained

Fit scores, salary estimates, costs, day counts: a number without a reason erodes trust.

- Every score or estimate opens its explanation in one step (hover/focus tooltip or a popover): what went in, which sources, how sure.
- Numbers carry their unit and context: "Good · 68" not "68"; "6 days" not "6"; "CHF 4 800–5 600 / month (3 sources)" not "5 200".
- Estimates show their range and sources (spec §8 salary); never fake precision.

### 5. Status never by colour alone

- Every status has a word or a shape as well as a colour: fit labels ("Strong · 82"), readiness badges ("Needs work"), RoundsChain nodes (check = passed, cross = failed, accent ring = current, grey ring = planned, dashed "?" = unknown, struck through = cancelled; spec §9).
- Graphic status elements carry an accessible name ("Rounds: submitted passed, interview waiting").
- Status colours differ in lightness as well as hue, and work for red–green colour blindness (D.4 checks this).
- Contrast: text 4.5:1, large text and non-text indicators 3:1, in light and dark (D.4 proves it in a table).

### 6. Keyboard-first

- Every action is reachable by keyboard; the command palette (Ctrl K / ⌘ K) reaches every screen and every frequent action.
- Lists that the user works through have single-key shortcuts (Inbox: J/K move, S save, D dismiss, Enter open, 1–9 dismiss reasons; spec §7, §8), shown in tooltips and the palette.
- Focus is always visible (a 2 px accent ring with an offset) and never lost after a dialog closes or an item disappears.
- Reading and tab order follow the visual order.

### 7. Built for two languages

German words are long and Swiss conventions differ from German ones. Layouts must survive both.

- Design with the German string, not the English one. Allow about 35 % more width for labels; buttons and badges grow, they don't truncate.
- Text wraps rather than truncates where it carries meaning (job titles, company names); truncation only with the full text on hover and focus.
- Ranges, percentages and amounts never break across lines: use a non-breaking space ("40–60 %", "CHF 4 800"). The board itself shows the failure ("Data Analyst 40–" / "60 %", see [`direction.md`](direction.md)).
- Dates, numbers and currency come from the locale preset (spec §15), never hard-coded. Swiss German uses "ss", never "ß" ([`voice-and-copy.md`](voice-and-copy.md)).
- Gender-inclusive job titles from postings ("Werkstudent:in") are shown as written.

## How to use these

- **D steps:** every wireframe and mock-up names the principles it had to trade off, if any.
- **UI steps (M0.8 onwards):** the screenshot check (light and dark) and the keyboard check in the Definition of Done test principles 3, 5 and 6; axe in E2E tests 5 and 6.
- A change that breaks a principle needs the owner's OK and a line in the PR body saying which one and why.
