// classic — one column, conservative (spec §10). D.8 sketch.
#import "theme.typ": *

#let (model, theme) = load()
#let accent = accent-of(theme)

#show: setup.with(model, theme)

#show heading.where(level: 1): it => block(above: 1.5em, below: 0.8em, breakable: false, {
  text(size: 0.95em, weight: "bold", fill: accent, tracking: 0.08em, upper(it.body))
  v(-0.55em)
  line(length: 100%, stroke: 0.5pt + line-color)
})

#header(model, theme)

#for s in model.sections {
  heading(level: 1, s.title)
  section-body(s)
}
