// Shared parts of every career-aid template (D.8 sketch).
// A template reads two inputs, both paths from the Typst root:
//   --input model=/data/cv.en-ch.json   resolved, language-specific content (the render model)
//   --input theme=/themes/classic.json  the theme's visual parameters (spec §5 `Theme`)
// Templates never contain Jane Doe's text and never compute anything from ids.

#let ink = rgb("#18181B")
#let muted = rgb("#52525B")
#let faint = rgb("#71717A")
#let line-color = rgb("#D4D4D8")

#let load() = (
  json(sys.inputs.at("model")),
  json(sys.inputs.at("theme")),
)

#let accent-of(theme) = rgb(theme.accentColor)
#let tint-of(theme) = accent-of(theme).lighten(90%)

// Page, text and PDF metadata. `margin` overrides the theme's margins (sidebar, letter).
#let setup(model, theme, margin: none, footer: true, body) = {
  set document(
    title: model.meta.title,
    author: model.meta.author,
    keywords: model.meta.at("keywords", default: ()),
  )
  set page(
    paper: "a4",
    margin: if margin == none { theme.marginsMm * 1mm } else { margin },
    footer: if footer {
      context {
        let total = counter(page).final().first()
        if total > 1 {
          set text(size: 0.8em, fill: faint)
          let labels = model.at("labels", default: (page: "Page", of: "of"))
          align(right)[#model.person.name · #labels.page #counter(page).display() #labels.of #total]
        }
      }
    },
  )
  set text(
    font: theme.font,
    size: theme.baseSizePt * 1pt,
    lang: model.lang,
    region: "ch",
    fill: ink,
  )
  set par(leading: 0.6em, spacing: 0.9em)
  set list(indent: 0.2em, body-indent: 0.5em, spacing: 0.45em, marker: text(fill: accent-of(theme))[•])
  show link: it => it
  body
}

// One contact line: "a · b · c", each a link.
#let contact-line(person, sep: [#h(0.5em)·#h(0.5em)]) = person.contact.map(c => link(c.url, c.text)).join(sep)

// The header shared by CV and letter, so both match (spec §10).
#let header(model, theme, align-to: left) = {
  let accent = accent-of(theme)
  set align(align-to)
  block(below: 0.4em, text(size: 2.2em, weight: "semibold", tracking: -0.01em, model.person.name))
  block(below: 0.6em, text(fill: muted, size: 1.05em, model.person.headline))
  block(below: 0.8em, text(size: 0.9em, fill: muted, contact-line(model.person)))
  line(length: 100%, stroke: 1.2pt + accent)
}

// A dated entry: title and organisation on the left, dates and a note on the right.
#let entry(e, title-weight: "semibold", compact: false) = {
  let org = (e.at("org", default: none), e.at("place", default: none)).filter(x => x != none).join(", ")
  let right = (e.at("dates", default: none), e.at("note", default: none)).filter(x => x != none).join(" · ")
  block(breakable: false, below: if compact { 0.7em } else { 1em }, {
    grid(
      columns: (1fr, auto),
      column-gutter: 1em,
      if compact {
        [#text(weight: title-weight, e.title)#if org != none [ — #text(fill: muted, org)]]
      } else {
        [#text(weight: title-weight, e.title) \ #text(fill: muted, org)]
      },
      text(fill: faint, size: 0.92em, if right != none { right } else { [] }),
    )
    if e.at("text", default: none) != none {
      v(0.4em, weak: true)
      e.text
    }
    if e.at("bullets", default: ()).len() > 0 {
      v(0.4em, weak: true)
      list(..e.bullets)
    }
  })
}

// Label / text pairs (skills, languages, personal details).
#let pairs(items, stacked: false) = {
  if stacked {
    for p in items {
      block(below: 0.55em)[#text(weight: "semibold", p.label) \ #text(fill: muted, p.text)]
    }
  } else {
    // Kept on one page: a skills table split across a page break reads as two lists.
    block(breakable: false, grid(
      columns: (auto, 1fr),
      column-gutter: 1.2em,
      row-gutter: 0.55em,
      ..items.map(p => (text(weight: "semibold", p.label), p.text)).flatten()
    ))
  }
}

// The body of any section, picked by which field the render model filled in.
#let section-body(s, compact: false, stacked: false) = {
  if s.at("text", default: none) != none { par(s.text) }
  if s.at("pairs", default: none) != none { pairs(s.pairs, stacked: stacked) }
  if s.at("entries", default: none) != none {
    for e in s.entries { entry(e, compact: compact) }
  }
}

// Photo, clipped to a circle. Only drawn when the theme turns it on and the model has one.
#let photo(model, theme, size: 30mm) = {
  let path = model.person.at("photo", default: none)
  if theme.photo and path != none {
    box(width: size, height: size, radius: 50%, clip: true, image(path, width: size, height: size))
  }
}
