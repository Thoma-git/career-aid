// sidebar — two columns: photo, contact, details, skills and languages on the left (spec §10). D.8 sketch.
#import "theme.typ": *

#let (model, theme) = load()
#let accent = accent-of(theme)
#let m = theme.marginsMm * 1mm
#let side-width = 64mm

// Sections that go to the sidebar; everything else is the main column, in model order.
#let side-kinds = ("skills", "languages", "interests")

#show: setup.with(model, theme, margin: (left: 0mm, right: m, top: m, bottom: m))
#set page(background: place(left + top, rect(width: side-width, height: 100%, fill: tint-of(theme))))

#let side-heading(title) = block(above: 1.4em, below: 0.6em,
  text(size: 0.85em, weight: "bold", fill: accent, tracking: 0.08em, upper(title)))

#show heading.where(level: 1): it => block(above: 1.4em, below: 0.7em, breakable: false, {
  text(size: 1.05em, weight: "bold", fill: accent, it.body)
  v(-0.5em)
  line(length: 100%, stroke: 0.5pt + line-color)
})

#let sidebar = {
  set text(size: 0.95em)
  align(center, photo(model, theme, size: 34mm))
  side-heading(if model.lang == "de" { "Kontakt" } else { "Contact" })
  for c in model.person.contact { block(below: 0.45em, link(c.url, c.text)) }
  if model.person.details.len() > 0 {
    side-heading(if model.lang == "de" { "Persönliches" } else { "Personal details" })
    pairs(model.person.details, stacked: true)
  }
  for s in model.sections.filter(s => s.kind in side-kinds) {
    // Real headings in the sidebar too, so the PDF outline and text extraction see them.
    show heading: it => side-heading(it.body)
    heading(level: 1, s.title)
    section-body(s, stacked: true)
  }
}

#let main = {
  block(below: 0.4em, text(size: 2.2em, weight: "semibold", tracking: -0.01em, model.person.name))
  block(below: 0.9em, text(fill: muted, size: 1.1em, model.person.headline))
  line(length: 100%, stroke: 1.2pt + accent)
  for s in model.sections.filter(s => s.kind not in side-kinds) {
    heading(level: 1, s.title)
    section-body(s)
  }
}

#grid(
  columns: (side-width, 1fr),
  column-gutter: 9mm,
  pad(x: 8mm, sidebar),
  main,
)
