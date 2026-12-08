// compact — one column, dense, ATS-friendly (spec §10). D.8 sketch.
// No sidebar, no photo, no icons: text reads top to bottom in one order.
#import "theme.typ": *

#let (model, theme) = load()
#let accent = accent-of(theme)

#show: setup.with(model, theme)
#set par(leading: 0.5em, spacing: 0.7em)
#set list(spacing: 0.35em)

#show heading.where(level: 1): it => block(above: 1.1em, below: 0.55em, breakable: false, {
  text(size: 1em, weight: "bold", fill: accent, upper(it.body))
  h(0.6em)
  box(width: 1fr, baseline: -0.3em, line(length: 100%, stroke: 0.5pt + line-color))
})

// One-line header: name and headline left, contact right.
#grid(
  columns: (1fr, auto),
  column-gutter: 1em,
  [#text(size: 1.9em, weight: "semibold", model.person.name) \ #text(fill: muted, model.person.headline)],
  align(right, text(size: 0.92em, fill: muted, model.person.contact.map(c => link(c.url, c.text)).join(linebreak()))),
)
#v(-0.3em)
#line(length: 100%, stroke: 1pt + accent)

#for s in model.sections {
  heading(level: 1, s.title)
  if s.at("pairs", default: none) != none {
    // Inline pairs keep skills and languages to a line each.
    s.pairs.map(p => [#text(weight: "semibold", p.label): #p.text]).join([#h(0.4em)·#h(0.4em)])
  } else {
    section-body(s, compact: true)
  }
}
