# Trentorch: extracted design taste

> An earlier direction. The landing page now follows [tasteskill.dev](tasteskill.dev.md).

Measured from [trentorch.com](https://trentorch.com/) on 2026-12-15 at 1440×900, light theme. The same data is in [trentorch.com.json](trentorch.com.json).

## Design map

| Token | Value |
|---|---|
| Page, card, recess | `#fcfcfa`, `#ffffff`, `#f1f1ee` |
| Hairline | `#e8e8e3` |
| Text, three levels | `#171820`, `#4a4b55`, `#6b6c74` |
| Accent mark, text, wash | `#d11f1f`, `#ae1717`, `#f8dada` |
| Headline | Instrument Sans 600, `clamp(42px, 5.1vw, 80px)`, line height 0.96, tracking -0.042em |
| Section heading | Instrument Sans 600, `clamp(34px, 3.7vw, 56px)` |
| Aside | Instrument Serif 400, up to 46px |
| Figure label | Geist Mono 500, 10 to 12.5px |
| Radius | 4, 6, 10, 12px; pills for buttons and tags |
| Grid | 12 columns, 24px gutter, 1360px maximum |
| Section padding | `clamp(56px, 6.5vw, 96px)` |
| Motion | `cubic-bezier(.16, 1, .3, 1)` at 180, 280 and 520ms |

## Motion

- The headline rises on load while a dotted terrain fills the bottom of the hero.
- A red line under the nav tracks scroll progress.
- The curriculum section pins for 520vh while its cards travel sideways. This uses a CSS `view-timeline`, with no scroll listener.
- One statement inks in from 16% to full opacity as it crosses the screen.
- Figures respond to hover, sliders and step buttons.

## Taste DNA

### The drawing is the demo
- **Trigger**: When showing a technical product that has no photogenic object
- **Decision**: Live line-drawn figures over product screenshots
- **Reason**: An engineer trusts a mechanism they can poke more than a picture of an interface
- **Evidence**: The hero network traces a neuron on hover; the KV-cache sliders recompute memory; there are no product screenshots on a 16,441px page

### Red means look here
- **Trigger**: When every section needs a point of focus
- **Decision**: One red used as a pointer over a colour per topic
- **Reason**: One colour with one job tells the reader which of 50 identical lines matters
- **Evidence**: `#d11f1f` rounds to 0% of background area; each module glyph is black line work with one red element

### Three voices, three jobs
- **Trigger**: When claims, asides and data compete for attention
- **Decision**: Three type families with fixed roles over one family in many weights
- **Reason**: A change of voice tells the reader whether a line is a claim, a comment or a measurement
- **Evidence**: Sans at 600 for claims, italic serif for asides and formulas, mono at 10 to 12.5px for labels

### Flat paper, one dark room
- **Trigger**: When separating 12 sections
- **Decision**: 1px hairlines and space over tinted bands, gradients and heavy shadows
- **Reason**: The single dark section at the end then reads as a destination
- **Evidence**: `#fcfcfa` page against `#ffffff` cards; only the closing section is `#171820`

## What Incident Lab takes, and what it changes

| Taken | Changed |
|---|---|
| Paper ground, three type voices, hairline structure | Signal orange `#e0440e` means a failure and green `#1d7a54` means a verified fix, so colour carries state |
| Figures you can operate | Ours replay a recorded run of the checkout lab and the pricing lab's real request sequence |
| Pinned card rail, scroll progress, ink-in statement | Cards are the 14 labs, with a glyph for what breaks in each |
| Dotted ground and dot-matrix wordmark | The dots are latency columns that react to the pointer |
| | No numbered section labels, margin doodles or logo wall |
