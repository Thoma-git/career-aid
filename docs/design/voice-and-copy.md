# Voice and copy

Read this before writing any UI string, empty state, error message or translation (M0.8 onwards, M8.4 translation pass). It covers the **app's own words**. The words in generated CVs and letters follow the writing skills (spec §11) and the locale presets (spec §15); where both touch the same thing (Swiss orthography, "Sie"), they agree.

Principles: [`principles.md`](principles.md) (especially 1 "AI drafts, you decide", 2 "Local-first trust is visible", 3 "Calm over busy", 7 "Built for two languages"). Product terms: spec §1 glossary.

## 1. Voice

The app is a calm, competent assistant at the user's desk. It is on the user's side, never cheerful about bad news and never alarmed about small things.

| We are | We are not |
| --- | --- |
| Plain: short words, short sentences, one idea per sentence | Corporate ("leverage", "seamless", "Optimierungspotenzial") |
| Specific: names the job, the file, the number | Vague ("Something went wrong", "Ein Fehler ist aufgetreten") |
| Calm: states facts, offers the next step | Excited ("Awesome!", "🎉"), apologetic ("Oops!", "Sorry!"), alarmed (red capitals, "!!") |
| Honest about AI and data: says what is sent, to whom, and what it costs | Hiding the model, the provider or the cost behind "smart" or "magic" |
| Respectful of a stressful search: neutral about rejections and ghosting | Motivational ("Don't give up!", "Kopf hoch!") or judging ("You failed the interview") |

Rules that reviews can check:

1. **Sentence case** everywhere in English: buttons, headings, menu items, labels ("Mark as submitted", not "Mark As Submitted"). German follows normal noun capitalisation.
2. **Verbs on buttons**, naming the result: "Add a job", "Tailor a CV", "Download PDF". Never "OK", "Submit" or "Yes" alone; a confirm dialog repeats the verb ("Delete variant" / "Variante löschen").
3. **No exclamation marks** and no emoji in UI copy.
4. **The app never claims to send or apply.** Use "Mark as submitted", "Copy", "Open in mail app"; never "Send", "Apply now" (principle 1).
5. **AI output is called a draft** until the user accepts it: "AI draft", "Suggestion", never "Your new CV".
6. **Address the user directly**: "you" in English; formal **"Sie"** in German, in the UI as in letters. The app never says "we" / "wir"; when it reports its own failure, it names itself ("career-aid couldn't read the file").
7. **Numbers carry unit and context** (principle 4): "6 days", "Good · 68", "CHF 4 800–5 600 / month (3 sources)". Join number and unit with a non-breaking space; the range dash is an en dash without spaces ("40–60 %").
8. **Empty states**: one sentence on what will appear, one button for the next step. No apology, no celebration ("Offers appear here once a company makes one.").
9. **Length**: a label fits in 3 words, a tooltip in one sentence, a dialog body in three sentences. Longer help goes behind "Learn more" (a local page, never a web link that needs the network).

## 2. German: Swiss by default

The German UI is written once, in **Swiss Standard German** (one `de` translation file). The document locale (`de-CH`, `de-DE`, `de-AT`) changes generated documents only (spec §15), not the UI.

- **"ss", never "ß"**: Grösse, Strasse, Grüsse, schliessen, gemäss, Massnahme. The i18n lint (M0.9) fails on "ß" in the `de` UI file. `de-DE`/`de-AT` letter phrases ("Mit freundlichen Grüßen") live in the locale preset, not in the UI file.
- **Swiss vocabulary** in the UI: Lohn (not Gehalt), Pensum (not Arbeitszeitanteil), Inserat (not Stellenanzeige), Arbeitszeugnis, Notenauszug, Lebenslauf, Bewerbungsdossier. When Swiss and German usage differ, the Swiss word wins.
- **Quotation marks**: Swiss guillemets «…» (and ‹…› inside). English uses “…”.
- **Dates, numbers, currency** come from `Intl` for the locale (spec §15), never hand-formatted in a string. In examples here "CHF 4 800" stands for whatever `Intl` prints (de-CH: "CHF 4’800"). Short dates: "Di 15.12., 10:00"; long dates: "4. Dezember 2026".
- **Gender-inclusive**: the app's own words use neutral forms where they exist ("Studierende", "Kontaktperson"); where they don't, the colon form ("Werkstudent:in"). Text from postings is shown as written (principle 7).
- **Ellipsis**: "…" (one character) after a label that opens a dialog, with a space in German ("Verwerfen …") and without in English ("Dismiss…"); also for placeholders ("Suchen …").

## 3. English

- **British spelling** to match the docs ("organisation", "colour", "licence" as noun), except for fixed product or API names.
- Contractions are fine and keep the tone light ("can't", "doesn't").
- Swiss terms that have no exact English twin get the English word in the UI and keep the Swiss term in brackets only where the user meets it in postings: "Reference letter (Arbeitszeugnis)", "Workload (Pensum)", "Transcript (Notenauszug)". Spec §15 `en-CH` does the same in documents.

## 4. Terms list

One term per concept, in both languages. Glossary terms (spec §1) first, then Swiss job-search terms, then UI actions. When a string needs a concept, take the word from here; when a concept is missing, add it here in the same change.

The sidebar labels in [IA §3](information-architecture.md) are final: Start, Eingang, Bewerbungen, Profil, Lebensläufe, Briefe, Dokumente, Statistik, Einstellungen, Reparatur-Center.

### Product terms (glossary)

| Concept (spec §1) | EN UI | DE UI | Notes |
| --- | --- | --- | --- |
| Workspace | Workspace | Arbeitsbereich | The data folder in the switcher (decision 0013). Never "profile" in the UI. |
| Master profile | Master profile | Stammprofil | Sidebar item: "Profile" / "Profil". |
| Criteria | Criteria | Kriterien | |
| Writing style | Writing style | Schreibstil | |
| Job | Job | Stelle | "Inserat" is the posting text itself. |
| Evaluation | Evaluation | Beurteilung | |
| Fit (score) | Fit | Passung | Labels: Strong / Good / Partial / Weak → Stark / Gut / Teilweise / Schwach. |
| Application | Application | Bewerbung | Sidebar "Tracker" / "Bewerbungen". |
| Round | Round | Runde | Not "Stufe". Rounds chain: "Runden". |
| Theme | Theme | Design | |
| CV variant | CV variant (short: CV) | Lebenslauf-Variante (short: Lebenslauf) | |
| Readiness | Readiness | Status | Values below. |
| Snapshot | Submitted copy | Eingereichte Kopie | The UI never says "snapshot". |
| Skill | AI task | KI-Aufgabe | "Skill" stays a developer word (prompt files). |
| Checklist | Checklist | Checkliste | |
| Primary model | Primary model | Hauptmodell | |
| Backup model | Backup model | Ersatzmodell | |
| Company record | Company | Firma | Use "Firma" in the UI; "Arbeitgeber" only in prose where "Firma" reads wrong. |
| CV brief | CV brief | Vorgaben | e.g. "Vorgaben für den Lebenslauf". |
| Form answer | Form answer | Formularantwort | |

### Statuses

| State | EN | DE |
| --- | --- | --- |
| Readiness: Generated | Not reviewed | Nicht geprüft |
| Readiness: Needs work | Needs work | Überarbeiten |
| Readiness: Thumbs up | Ready | Bereit |
| Readiness: edited after Thumbs up | Edited after approval | Nach Freigabe geändert |
| Application: preparing | Preparing | In Vorbereitung |
| Application: submitted | Submitted | Eingereicht |
| Application: in process | In process | Im Prozess |
| Outcome: offer | Offer | Angebot |
| Outcome: rejected | Rejected | Abgelehnt |
| Outcome: withdrawn | Withdrawn | Zurückgezogen |
| Outcome: ghosted | No reply | Ohne Antwort |
| Job dismissed | Dismissed | Verworfen |
| Profile item unverified | Not confirmed | Nicht bestätigt |
| Checklist: missing / available / needs update / ready / not needed | Missing / Available / Needs update / Ready / Not needed | Fehlt / Verfügbar / Veraltet / Bereit / Nicht nötig |
| Blocking checklist item | Blocking: … | Blockiert: … |

"Ghosted" is a word for the docs and data, not the UI: the UI says "No reply" / "Ohne Antwort", which states a fact and blames nobody.

### Swiss job-search terms

| DE (as used in the UI) | EN UI | Meaning |
| --- | --- | --- |
| Pensum | Workload | Percentage of full time ("40–60 %"). |
| Arbeitszeugnis (pl. Arbeitszeugnisse) | Reference letter | Written reference from a past employer. Not "Referenz". |
| Referenz, Referenzperson | Reference (person) | A contact who can be asked about the user. |
| Notenauszug | Transcript | Grades from a school or university. |
| Leistungsübersicht | Credit overview | ECTS credits list; a kind of transcript. |
| Diplom | Diploma | |
| Bewerbungsdossier (short: Dossier) | Application dossier | The one combined PDF (spec §12). |
| Motivationsschreiben | Cover letter | Letter type in the UI; "Brief" for letters in general. |
| Lebenslauf | CV | |
| Inserat | Posting | |
| Lohn | Salary | "13. Monatslohn" = 13th salary. |
| Werkstudent:in, Praktikum | Working student, Internship | Job types; postings' own wording is kept. |
| Aufenthaltsbewilligung (B, C, G …) | Residence permit | Personal detail, off by default (spec §15). |
| Beilagen | Attachments | Letter attachments line. |
| Nachfassen | Follow up | |

### Frequent actions

| EN | DE |
| --- | --- |
| Add a job | Stelle hinzufügen |
| Start application | Bewerbung starten |
| Tailor a CV | Lebenslauf anpassen |
| Mark as submitted | Als eingereicht markieren |
| Dismiss… | Verwerfen … |
| Accept / Reject (a suggestion) | Annehmen / Ablehnen |
| Confirm (a profile item) | Bestätigen |
| Save to master profile | Ins Stammprofil übernehmen |
| Regenerate | Neu erzeugen |
| Create dossier | Dossier erstellen |
| Upload / Download PDF | Hochladen / PDF herunterladen |
| Open Repair Center | Reparatur-Center öffnen |
| Keep my data on this device | Meine Daten auf diesem Gerät behalten |
| Local only (badge) | Nur lokal |
| Stays on your computer | Bleibt auf Ihrem Computer |

## 5. Messages: what happened, what you can do

Every error, warning and blocked action has the same shape:

1. **What happened**, in the user's terms, naming the thing: the file, the job, the model.
2. **Why**, only if it helps the user act (one short clause).
3. **What you can do**: one primary action as a button, at most one secondary.
4. **Details** (error code, path, raw message) behind "Show details", for bug reports; never the headline.

Don't blame the user, don't say "invalid" or "error" in the headline, and never lose what they typed. When nothing is lost, say so ("Your data is unchanged").

| Situation | EN | DE |
| --- | --- | --- |
| File failed validation (spec §4, quarantine) | **career-aid couldn't read `profile.yaml`.** It was moved to quarantine; nothing was deleted. [Open Repair Center] | **career-aid konnte `profile.yaml` nicht lesen.** Die Datei wurde in die Quarantäne verschoben, nichts wurde gelöscht. [Reparatur-Center öffnen] |
| Prompt too large (context check, spec §13) | **This job posting is too long for gemma3 4B.** Shorten the posting or choose a model with a larger context. [Choose model] | **Dieses Inserat ist zu lang für gemma3 4B.** Kürzen Sie das Inserat oder wählen Sie ein Modell mit grösserem Kontext. [Modell wählen] |
| Ollama not running | **Ollama isn't running.** Start Ollama, then try again. AI features are paused; everything else works. [Try again] | **Ollama läuft nicht.** Starten Sie Ollama und versuchen Sie es erneut. KI-Funktionen sind pausiert, alles andere funktioniert. [Erneut versuchen] |
| Cloud call blocked by "Local only" | **Not sent: Local only is on.** This task would send your CV to Anthropic. Use a local model, or turn off Local only for this call. [Use local model] | **Nicht gesendet: «Nur lokal» ist aktiv.** Diese Aufgabe würde Ihren Lebenslauf an Anthropic senden. Nutzen Sie ein lokales Modell oder erlauben Sie diesen einen Aufruf. [Lokales Modell nutzen] |
| Job page unreachable | **The job page couldn't be loaded** (the site didn't answer). Paste the posting text instead. [Paste text] | **Die Stellenseite konnte nicht geladen werden** (die Website antwortet nicht). Fügen Sie den Text des Inserats ein. [Text einfügen] |
| Budget reached | **This month's AI budget (CHF 5) is used up.** Raise the budget or use a local model until 1 January. [Change budget] | **Das KI-Budget für diesen Monat (CHF 5) ist aufgebraucht.** Erhöhen Sie das Budget oder nutzen Sie bis 1. Januar ein lokales Modell. [Budget ändern] |
| Submitted copy changed on disk | **A submitted copy was changed.** Submitted copies are read-only; the change was kept as a separate file. [Show changes] | **Eine eingereichte Kopie wurde verändert.** Eingereichte Kopien sind schreibgeschützt; die Änderung wurde als eigene Datei behalten. [Änderungen zeigen] |

Severity sets the container, not the wording: inline next to the field for a single input, a banner on the screen for a screen-wide problem, a dialog only when the user must decide before going on, and the Repair Center for anything that persists. Toasts are for confirmations ("Copied", "Kopiert"), never for errors the user must act on.

### Confirmations and destructive actions

- Confirm only what can't be undone. The title asks with the verb and the object ("Delete the variant «Data DE»?"); the body says what is lost and what stays; the buttons repeat the verb ("Delete variant" / "Cancel").
- Undoable actions don't ask; they show a toast with "Undo".

## 6. Writing for translation (developers)

- Every string lives in the translation files (spec §15); keys are named by place and purpose (`tracker.card.waitingDays`), not by the English text.
- Use i18next plurals and interpolation; never build sentences by joining fragments, because German word order differs ("wartet 6 Tage" vs "waiting 6 days").
- Give translators context for short or ambiguous strings (a key comment: "button, opens the dismiss-reason menu").
- Write the German string with the design, not after it: layouts are tested with German first (principle 7).
- M8.4 reviews the German UI against this file; a term that differs from section 4 is a bug.
