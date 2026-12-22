# Design system

## Tokens (src/index.css)
- Direction (decided 18 Dec 2026, revised the same day): minimal, in the manner of a modern answer engine. Flat warm background, dark teal ink, one teal accent, grotesk type, pill controls, rounded cards. Built from free equivalents; no vendor logo, wordmark, name or proprietary font.
- Four colours only: paper `#fbfaf4` (background), white (surfaces, at 60 to 70% opacity), ink `#13343b` (text), teal `#1b6f7b` (primary button, links, focus ring, progress, selected state, citation numbers). Every other tone is one of these at lower opacity: muted text is ink at 72%, borders are ink at 10%, hover and selected fills are teal at 10%. No red: errors use ink with an icon and words.
- No gradient and no background artwork.
- Glass is used on three floating layers only: the sticky header (paper at 70%, blur 20px, bottom hairline), the rating and decision dock (white at 60%, blur 20px, hairline, faint shadow) and tooltips. Everything else is a flat `surface` (white at 70%, hairline, no blur, no shadow). Fallback to near-opaque where the browser cannot blur or `prefers-reduced-transparency` is set.
- Contrast is measured on rendered pixels (worst backdrop pixel under each text box, list orders with the panel in the first and in the second block, 390 and 1280px wide): every text at least 4.5:1, except content that has scrolled under the glass header, which the header blurs.
- Light only (`color-scheme: light`). No theme toggle: a fixed look keeps the stimulus constant.
- Radius: base 14px; cards and the dock 24 to 28px; chips 16px; buttons and toggles are pills.

## Type
Hanken Grotesk Variable, self-hosted (`@fontsource-variable/hanken-grotesk`), no external font request.
Headings regular weight (400), tight tracking: consent 40, other screens 34, question 30. Answer prose 18/1.65. UI text 15-16. Meta 13. Tabular numerals for ratings.

## Logo
None. The study shows no institutional or vendor logo on any screen, so that every page is the same neutral frame in both blocks. The university is named in the consent text and footer only.

## Layout
Single column: 760px on trial screens, 640px on text screens, 20 to 24px side padding. Sticky glass header 56px (study label, question counter, 2px progress line). Text screens are plain text on the page, with flat surfaces for the three facts, the option rows and the consent line. Trial: answer as plain text, bottom dock (rating, then decision) as a glass card.

## Trial screen order
Question, Sources row (three chips), Reasoning row (only in the block with the panel, collapsed), Answer prose with citation markers, dock.
Step A: chips locked (lock icon, tooltip "Unlocks after you rate the topic"), dock holds one 5-point rating (familiarity with the topic) and "Continue to sources". The dock has a fixed minimum height (218px) so that step A and step B occupy the same box.
Block screens: `Part 1 of 2` and `Part 2 of 2` are plain text screens (heading, one or two sentences, one button) that state whether the Reasoning panel is shown in the part. After each part, "Your impression of the assistant" shows the eight statements of the trust scale as 1 to 5 rating rows (Strongly disagree to Strongly agree), one page, no default, Continue enabled when all eight are set.
Step B: chips become links (external-link icon, new tab), dock holds Accept and Reject and "Confirm decision".

## Components (shadcn/ui, radix, vega preset)
Button, Collapsible, ToggleGroup (ratings, choices), RadioGroup, Checkbox, Textarea, Progress, Tooltip, Alert, Field, Label, Separator, Badge.

## Motion
150-200ms opacity/transform only; chip unlock uses a short colour transition; everything disabled under `prefers-reduced-motion`.

## Accessibility
Contrast at least 4.5:1, visible focus ring on every control, labelled inputs (no placeholder-only labels), logical heading order (one h1 per screen), touch and click targets at least 40px, ratings reachable by keyboard (arrow keys inside ToggleGroup), locked chips are `aria-disabled` buttons with the reason in their accessible description.
