# Design language

fahrma shares its design language (v9) with [pomale](https://github.com/percuro/pomale), a habit tracker by the same author, and with the other apps of the household. They are web apps that have to feel right in a browser tab and as an installed app on a phone's home screen. They share spacing, type, components, the look of glass and behaviour; colours, shapes and one signature element belong to each app alone.

The apps follow the ergonomic rules of iOS and Android (target sizes, navigation at the bottom, safe areas) but imitate neither system's look.

## Principles

1. **Entered in seconds.** The most frequent action is the largest area within reach of the thumb. One primary button per view.
2. **Calm and honest.** Colour stands for meaning (a state, the primary action). A state is always a word or a symbol; colour only supports it.
3. **Numbers are exact.** Digits of equal width, right-aligned in lists, and one large figure per view (`.figure`, `.stat.hero`).
4. **Content before frame.** Panes of glass with an edge of light and a soft shadow; the navigation floats above them. Forms and long lists are calm panes without instruments.
5. **At home everywhere.** One layout for the tab, the home-screen app and a desktop window, driven by the window's width and the safe areas.
6. **One system, two characters.** The same anatomy, a different colour world, shape and signature.

## Foundation

| Topic | Rule |
|---|---|
| Spacing | 4 px steps, `--space-1` to `--space-7` (4 to 48 px) |
| Type | Instrument Sans, delivered with the app; digits of equal width everywhere. Sizes 12 / 14 / 16 / 18 / 24 px, figures on tiles 42 px; nothing below 12 px. On iPhone and iPad the base size follows the system text size |
| Touch targets | At least 44 × 44 px (`--tap`), 8 px apart |
| Window classes | Compact below 600 px, medium up to 839 px, wide from 840 px. The navigation sits at the bottom up to 839 px and in the top bar from 840 px; content may use columns from 600 px |
| Content width | 46 rem, wide pages 64 rem |
| App frame | Top bar with the name and the account, opaque up to the edges (browsers take the colour of their own bars from it). Navigation with three to five places, each an icon and a short word, as a floating bar of glass at the bottom. Safe areas on every side |
| Icons | One set (`components/Icons.tsx`): 24 px grid, 2 px stroke, round ends, colour from the text. No Unicode characters as icons |
| Contrast | Text 4.5 : 1, edges of controls and the focus ring 3 : 1, in the light and the dark scheme |
| Motion | An answer to a finger: a tile gives way, the light follows the touch, numbers and columns settle. Never needed to understand anything, and all of it behind `prefers-reduced-motion` |
| Light and dark | Both schemes are equal. The system decides, or the person per device in the profile (`lib/appearance.ts`, `AppearanceChoice.tsx`) |

### Colour roles

Every colour in the interface is a role. Every app defines the same roles in their `styles/theme.css`, once for the light and once for the dark scheme:

- Surfaces: `--bg`, `--surface`, `--surface-2`, `--border` (hairline), `--border-strong` (edge of fields and buttons, at least 3 : 1)
- Text: `--text`, `--muted`
- Brand: `--accent` (links), `--accent-fill` / `--on-accent-fill` (primary button), `--accent-soft` / `--on-accent-soft`, `--highlight` / `--on-highlight` (the active place, "now")
- Frame: `--chrome`, `--on-chrome`, `--chrome-muted`, `--chrome-brand`, `--chrome-border`, `--chrome-focus`
- The featured card: `--feature-*` (at most one per view)
- Light (since v8): `--lit-1`, `--lit-2`, `--on-lit` for what is lit (primary button, chosen chip), `--mark-1`, `--mark-2` for the strokes and fills of instruments (`--mark-2`: now, and you), `--glass-1`, `--glass-2` for the ends of a pane, `--sun` for the light in the corner of a tile
- Meaning: `--plus`, `--minus`, `--danger` / `--on-danger`, `--danger-text` / `--danger-bg`, `--warn-*`, `--info-*`, `--ok-*`
- Other: `--focus`, `--shadow`, the radii `--radius-s/m/l`, `--radius-button`, `--radius-field`, `--radius-pill`, and `--font-display`

`styles/tokens.test.ts` checks 40 pairs of these roles against the contrast minimum in both schemes, and that the theme defines exactly this set.

### Tiles and instruments

`.tile` in `.tiles`: a tile starts with its number (`.fig`) or its sentence (`.txt`); one instrument stands beside it and never instead of it. At most four per view. The numbers of every instrument also stand there as text or in `.sr-only`. A tile that leads somewhere is covered by one link (`.cover`). `.group` holds rows that lead somewhere.

### Components

App frame (`.topbar`, `.brand`, `.appnav`, `.content`), button (`.button` with `.primary`, `.quiet`, `.danger`, `.small`, `.icon`), `.icon-button`, `.link-button`, field (`.field`, `.hint`, `.error`), `.chips` / `.chip`, `.stepper`, `.card` (and `.card.feature`), `.list` / `.row`, `.badge`, `.stats` / `.stat`, `.notice`, `.dialog` and `.sheet` (from the bottom on a phone), `.toast`, `.banner`, tables.

### Settings (since version 9)

Profile, group and administration are groups of rows (`components/SettingRow.tsx`): an icon, the name, below it in words what is set, an arrow. Nothing is edited on the overview; a row opens a sheet.

- The arrow means "leads on". What happens at once, such as logging out, is a row without one.
- A choice of a few saves at once (`components/Options.tsx`); there is a *Save* button only where fields belong together.
- One person is one row, and so is one car. Removing and deleting are never in a list: they are the last row in the sheet of the thing, and the question names the thing and what follows.
- A link or a key that is shown once stands in a `components/CopyField.tsx`.
- Every sheet has an address (`?open=devices`, `hooks/useOpenSheet.ts`), so that another page can lead there and a reload keeps it.

## The character of fahrma: night drive

| | |
|---|---|
| Colour world | Ink blue and headlight amber on cool greys |
| Frame | A dark top bar in the light and in the dark scheme, the name in amber |
| Primary button | Amber light with dark text, in both schemes |
| Highlight | Amber: the active place, "running", "today" |
| Shape | Firm corners: 18 px for tiles, cards and groups, 12 px for buttons |
| Signature | Large figures for kilometres and money; a running trip is **the** dark card with its odometer reading, lit from a corner; the day of the car as a lane of 96 quarters of an hour |
| App icon | Dark, a car from the front with two amber headlights |

pomale is the opposite on purpose: a light top bar, moss green on paper, capsule buttons and a ring as its signature. The two app icons differ in lightness, not only in hue, so they can be told apart without colour vision.

## Files

```
frontend/src/index.css               the five layers, in order
frontend/src/styles/tokens.css       spacing, type, sizes, motion     shared
frontend/src/styles/base.css         element defaults                 shared
frontend/src/styles/components.css   components                       shared
frontend/src/styles/glass.css        the look since v8: panes, tiles, instruments, movement   shared
frontend/src/styles/glass.test.ts    contrast test of those surfaces  shared
frontend/src/assets/fonts/           Instrument Sans and its licence (OFL)   shared
frontend/src/styles/utilities.css    helper classes, topmost layer    shared
frontend/src/styles/tokens.test.ts   contrast test of the theme       shared
frontend/src/components/Icons.tsx    the icon set                     shared
frontend/src/lib/appearance.ts       light or dark per device, with AppearanceChoice.tsx   shared
frontend/src/lib/touch.ts            the light under the finger, with hooks/useSheet.ts    shared
frontend/scripts/design-pull.sh      takes the shared files in        shared
frontend/design-language.lock        the version they come from
frontend/src/styles/theme.css        colour roles, radii of fahrma
frontend/src/styles/app.css          what only fahrma has
frontend/src/app/icon.svg            app icon; `node scripts/icons.mjs` writes public/
```

The files marked *shared* are identical in all apps; `theme.css` is the theme of fahrma there. They come from the maintainer's design language, a private repository: `frontend/scripts/design-pull.sh` takes a tagged version of it, `frontend/design-language.lock` names that version, and `frontend/scripts/design-pull.sh --check` shows whether the copies still match it. The copies are checked in, so building never needs that repository. If a change to them is needed, make it here and say so in the pull request; the maintainer carries it into the design language and on to the other projects.

Checks: `npm test` (contrast of the theme and the glass), and in `e2e/tests/design.spec.ts` an automatic WCAG 2.2 AA scan of the main pages in both colour schemes, no sideways scrolling at 320 px, the window title and the position of the navigation.

## Sources

- Apple Human Interface Guidelines: [Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [Layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Typography](https://developer.apple.com/design/human-interface-guidelines/typography), [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility), [Color](https://developer.apple.com/design/human-interface-guidelines/color), [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- Material 3 and Android: [Window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes), [Navigation bar](https://developer.android.com/develop/ui/compose/components/navigation-bar), [Touch target size](https://support.google.com/accessibility/android/answer/7101858)
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/)
- web.dev: [PWA app design](https://web.dev/learn/pwa/app-design)
- [GOV.UK Design System: Layout](https://design-system.service.gov.uk/styles/layout/), [Nielsen Norman Group: 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)
