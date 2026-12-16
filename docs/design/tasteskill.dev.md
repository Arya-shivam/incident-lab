# Tasteskill: extracted design taste

Measured from [tasteskill.dev](https://www.tasteskill.dev/) on 2026-12-16 at 1440×900 and 390×844. The same data is in [tasteskill.dev.json](tasteskill.dev.json), and the parts are rebuilt in live code in [taste/tasteskill](../../taste/tasteskill/index.html). This is the reference for the current landing page.

## Design map

| Token | Value |
|---|---|
| Page, card, recess | `#f8f4ee`, `#ffffff`, `#f3eee7` |
| Hairline | `#140a05` at 5 to 6% |
| Text, two levels | `#1a0e08`, and the same ink at 62% |
| Sunrise, top to bottom | `#140a05`, `#2a1309`, `#7a2306`, `#ff5b14`, `#ff7a2e`, `#ffc9a3`, `#f8f4ee` |
| Orange text, full flood | `#c2410c`, `#e8500e` |
| Headline | Google Sans Flex 600, rounded, 84px, line height 1.02, tracking -0.042em |
| Section heading | Google Sans Flex 600, 44px, line height 1.08, tracking -0.035em |
| Card heading | Google Sans Flex 600, 32px, line height 1.14, tracking -0.03em |
| Body | Google Sans Flex 400, 16 to 17px, line height 1.55 |
| Command | Google Sans Code 500, 14px |
| Radius | 11px controls, 13px tab bar, 16px nav, 20px cells, 24 and 28px cards |
| Widths | 880, 1080 and 1200px, with a 24px gutter (16px on phones) |
| Section padding | 144px |
| Motion | `cubic-bezier(.16, 1, .3, 1)` for entrances, `cubic-bezier(.2, .8, .2, 1)` for hovers |

## Motion

- Headline words swing up out of their own line: 112% down and 7° rotated to flat in 950ms, 42ms apart.
- The sky brightens over 1.4s on load, then its glow drifts on a 16s loop.
- The product frame starts at 26° and 84% scale, and lies flat as it scrolls into view.
- Content rises 28px over 900ms, 70ms apart.
- The selected tab is one white chip that slides for 520ms. The panel behind it wipes for 820ms while the old one recedes to 88%.
- One pinned scene floods the cream page with orange, then sets into night.
- The footer wordmark rises letter by letter over a second sunrise.

## Micro-interactions

- Hovers arrive in 140ms and leave in 200ms.
- A press drops 1px and scales to 98.5% for 90ms.
- Arrows move 3px, cards lift 2px, and underlines draw from the left and leave to the right.
- The copy icon turns into a tick in 150ms.
- The nav hides while scrolling down, returns while scrolling up, and changes from glass to white over light sections.

## Taste DNA

### The page is a sunrise
- **Trigger**: When a technical product needs one image people remember
- **Decision**: One night-to-day gradient over a product illustration or photograph
- **Reason**: It gives the page a time of day, so dark opening, light middle and dark close read as one story
- **Evidence**: The hero runs through seven stops from `#140a05` to the page colour; the footer repeats it

### Colour is light, not paint
- **Trigger**: When using a very strong accent
- **Decision**: Orange in skies, glows and one full-screen flood over orange buttons and links
- **Reason**: Controls stay calm and readable while the page still feels hot
- **Evidence**: Buttons are white or `#1a0e08`; orange covers about 10% of sampled frames

### Brown ink everywhere
- **Trigger**: When choosing neutrals beside a warm accent
- **Decision**: One brown-black at several opacities over a grey scale
- **Reason**: Borders, text and shadows then share the temperature of the sunrise
- **Evidence**: Text is `#1a0e08` and 62% of it; rings are `#140a05` at 5 to 6%; shadows are tinted brown

### Show it working, then say little
- **Trigger**: When explaining what a tool does
- **Decision**: A large frame with switchable examples over a feature list
- **Reason**: A visitor judges the output before reading any claim
- **Evidence**: The tilting frame sits directly under the headline, and story cards give the picture the wider share, 1.14 to 1

## What Incident Lab takes, and what it changes

| Taken | Changed |
|---|---|
| The night-to-sunrise sky | It carries our own story: the alert comes at 3 AM and the fix is ready by morning |
| Tilting frame with a sliding tab chip and wipes | Each of the four tabs is a bug the visitor can trigger |
| Story cards, hairline cells, hanging tab | The cells are the 14 labs, with a glyph for what breaks in each |
| Orange as the accent | Orange text also means a failure, and green means a checked fix |
| Full-screen flood and sunrise footer | The line is "AI can write the fix / You explain it." |
| Fonts | None changed. Both are under the SIL Open Font License and are bundled |
| | No copied text, pictures, icons or logos |
