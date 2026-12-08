// letter — Swiss cover letter (spec §11), sharing the CV theme's header, font and accent. D.8 sketch.
// Layout follows the Swiss window-envelope convention (SN 010130, window on the right):
// the recipient block sits about 118 mm from the left edge and 50 mm from the top of an A4 page.
#import "theme.typ": *

#let (model, theme) = load()
#let accent = accent-of(theme)

#let margin = (left: 25mm, right: 20mm, top: 15mm, bottom: 18mm)
#let window = (x: 118mm, y: 50mm, width: 75mm, height: 45mm)

#show: setup.with(model, theme, margin: margin, footer: false)
#set par(justify: false, leading: 0.65em, spacing: 1.1em)

// Everything above the place-and-date line has a fixed height, so the window stays in place.
#block(height: window.y + window.height - margin.top, width: 100%, {
  header(model, theme)
  place(top + left, dx: window.x - margin.left, dy: window.y - margin.top, block(width: window.width, {
    // Return-address line, small and underlined, readable through the window.
    text(size: 0.7em, fill: faint, underline(stroke: 0.4pt + line-color,
      ((model.person.name,) + model.person.address).join(" · ")))
    v(0.5em)
    model.recipient.join(linebreak())
  }))
})

#v(6mm)
#model.placeDate

#v(8mm)
#text(weight: "bold", model.subject)

#v(4mm)
#model.salutation

#for p in model.body { par(p) }

#v(2mm)
#model.closing

#v(14mm)
#model.signature

#v(8mm)
#text(size: 0.92em, fill: muted)[#text(weight: "semibold", model.attachments.label): #model.attachments.items.join(", ")]
