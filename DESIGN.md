# Cinescape design system

This file is the source of truth for the interface. It covers type, materials,
motion, controls and mobile rules. Read it before you add a page, a card or a
button.

## 1. Type

One stack, one scale. Do not set a custom `font-[-apple-system,...]` per page.

| Role | Class | Size / line | Weight |
| --- | --- | --- | --- |
| Large title | `.type-large-title` | 34 / 41 | 700 |
| Title 1 | `.type-title-1` | 28 / 34 | 700 |
| Title 2 | `.type-title-2` | 22 / 28 | 700 |
| Title 3 | `.type-title-3` | 20 / 25 | 600 |
| Headline | `.type-headline` | 17 / 22 | 600 |
| Body | `.type-body` | 17 / 22 | 400 |
| Subhead | `.type-subhead` | 15 / 20 | 400 |
| Footnote | `.type-footnote` | 13 / 18 | 400 |
| Caption | `.type-caption` | 12 / 16 | 400 |
| Caption 2 | `.type-caption-2` | 11 / 13 | 500, uppercase |

Rules:

- Body text is 15px or larger on a phone. Use `text-[13px]` only for metadata.
- Nothing is smaller than 11px. Replace `text-[9px]` and `text-[10px]` when you
  touch a page.
- Large titles get tighter tracking (`-0.3px` to `-0.4px`). Small text does not.
- Numbers that change (counts, ratings, timers) get `tabular-nums`.
- Long titles get `line-clamp-*` and `text-balance` on headings.

## 2. Materials

| Class | Use |
| --- | --- |
| `.glass-panel` | Content panels, cards, sheet bodies, empty states |
| `.glass-bar` | Bars, docks, popovers, chips over video |
| `.hairline` | A 0.5px separator that stays visible on any frame |
| `.press` / `.press-sm` | A press answer: scale 0.97 / 0.94 on `:active` |
| `.focus-ring` | Keyboard focus ring, 2px white at 60% |

Rules:

- Glass goes on the layer above content, never on text and never stacked twice.
- A surface needs a lit top edge: `inset 0 1px 0 rgba(255,255,255,.09)`.
- Do not put a hard border on glass. Use `0.5px` at 10 to 12% white.
- Content on a photo gets a scrim (top or bottom gradient), not a solid box.

## 3. Motion

- Curve: `ease-smooth` = `cubic-bezier(0.2, 0.8, 0.2, 1)`. Enter 220 to 300ms.
  Exit 150 to 220ms.
- Press feedback is instant (scale), then the answer follows.
- Never animate `width`, `height`, `top` or `left`. Animate `transform` and
  `opacity`.
- Entrance animations run once. Do not fade in every section on scroll.
- `prefers-reduced-motion` turns the transform and the duration off in
  `index.css`. Keep that guard.

## 4. Controls

- Minimum hit target: 44 by 44px. Icon buttons use `h-11 w-11`.
- One capsule action per screen. Use `.btn-capsule` for it.
- Icon + label for primary actions. Icon only needs an `aria-label` and a
  `title`.
- Destructive actions are red text, never a red filled button on a glass panel.
- Every control has a pressed state, a disabled state and a focus ring.
- Text fields are 16px or more when focused on iOS (handled globally), so the
  page does not zoom.

## 5. Layout and mobile

- Page height uses `min-h-[100dvh]`, never `100vh` (the iOS URL bar).
- Fixed bars respect `env(safe-area-inset-*)`. The Navbar does this with
  `pt-safe`; sheets do it with `pb-[max(1rem,env(safe-area-inset-bottom))]`.
- Horizontal rails use `.rail` for scroll snapping and `overscroll-contain`.
- Modals stay under 90dvh and scroll inside the body, not the page.
- The page body keeps `overscroll-behavior-y: none`, so a pull does not bounce
  the whole app.
- Hover only runs on hover devices (`future.hoverOnlyWhenSupported`), so a tap
  cannot leave a card lifted or a trailer playing.

## 6. Accessibility

- Contrast: body text at least 4.5:1, large text at least 3:1.
- Focus is always visible. Do not remove the outline without a replacement.
- `prefers-reduced-transparency`, `prefers-contrast: more` and
  `forced-colors: active` are handled in `index.css`. Test them.
- Every image has an `alt`; decorative art has `alt=""`.
- A dialog has `role="dialog"`, `aria-modal`, a label and Escape to close.

## 7. What this pass changed

- `tailwind.config.js`: system font stacks, `ease-smooth` / `ease-spring`,
  `shadow-glass` / `shadow-lift` / `shadow-control`, safe-area spacing,
  hover only when the device supports it.
- `src/index.css`: design tokens, materials, press states, Dynamic Type scale,
  safe-area helpers, iOS zoom guard, reduced motion, reduced transparency,
  high contrast and forced colours.
- `src/App.css`: removed the old Arial body rule and dead layout classes that
  overrode the system stack.
- `public/index.html`: `viewport-fit=cover`, `color-scheme`, iOS standalone
  title and status bar.
- `src/components/EmptyState.tsx`: a single message pattern, glass panel and one
  action.
- `src/components/Loading.tsx`: one quiet indicator that follows reduced motion.
- `src/components/MovieCard.tsx`: new material, type and press answer; trailer
  previews only on pointer devices.
- `src/components/Navbar.tsx`: safe-area top inset, 44px controls, clearer bar
  material.
- `src/App.js`: page loader uses a 100dvh shell and a status role.

## 8. Next passes (page by page)

These pages still carry older ad-hoc styles and need the same treatment:

1. `Home`, `Trending`, `Toprated`, `Upcoming` (hero and rails)
2. `Explore`, `SearchResults`, `Watchlist`, `History`, `Favourites`
3. `MovieDetails`, `Tvdetails`, `Talentsdetails`, `TalentsProfilePage`
4. `MyList`, `Activity`, `MemberProfile`, `ProfilePage`, `Settings`
5. `LoginPage`, `SharedList`, `DirectorsCut`, `Roulette`

For each page: replace the root font, replace 9 to 10px labels, raise targets to
44px, swap the local card markup for `MovieCard` or `.glass-panel`, and use
`min-h-[100dvh]` plus safe-area padding.

## 9. Known gaps

- There is no bottom tab bar on a phone. A 5-tab mobile shell (Home, Explore,
  My List, Activity, Profile) would help. It was not added because the floating
  action bars in My List and the player would need a layout change first.
- Light mode is not designed. The app reads `theme` from storage but every
  surface is dark.
- The interface was not reviewed in a browser in this pass. The build and the
  linter pass; the visual result needs a check on a phone and on desktop.

## 10. Founder identity

The founder account (`hTZHmNaQ6uPY17l45jhkE70rlpq1`) keeps the same profile
layout as every member, with four exclusive elements on top.

- `src/config/founder.ts` holds the UID, role text, the starting introduction
  and the starting Founder's Picks collections. It is the fallback, not the
  live copy.
- `FounderBadge` shows a red seal and a verified mark under the name on both
  `ProfilePage` and `MemberProfile`. It sweeps once on load and again on hover.
- A thin red frame (`.founder-frame`) marks the profile card on desktop, and
  the Creator's Note uses `.founder-note`. Founder surfaces use a deep red and
  black cinema palette. The Picks eyebrow uses the bat mark from `BatIcon`.
- Founder icons come from several sets, so each one has the right weight:
  `BatIcon` (local bat emblem), Phosphor for the verify seal, the note pencil,
  the release rocket and the loading spinner, Iconsax for the note mark and the
  pinned star, Heroicons v2 (`react-icons/hi2`) for search, add, close and the
  field icons, and Lucide for the rest of the app.
- `CreatorNote` carries the introduction, the vision note and a small
  "What's New at Cinescape" card.
- `FounderPicks` renders the pinned and curated collections. Posters load from
  TMDB for the open collection only, with the stored title as fallback.
- Founder surfaces use the shared material rules: a lit top edge, 240 to 280ms
  `ease-smooth`, a 2px hover lift, a 0.985 press, and one sheen pass on hover.
  The collection cards become a snap rail under 640px.

`src/config/founder.ts` holds the starting picks. On the founder's own profile,
`FounderPicks` shows an "Edit picks" button. The founder searches TMDB, adds a
film or series, removes titles with the X on each poster, and changes the title,
tagline and description of the open collection.

`CreatorNote` shows an "Edit note" button on the founder's own profile. It edits
the note lines, the release version, the release title and the release items.

Edits save to the `founderPicks/{collectionId}` and `founderContent/profile`
Firestore documents through `src/services/founderPicksService.ts`. Every
signed-in member reads those documents, so the public profile shows the same
content. Publish the updated rules in `firestore.rules` before the first save.
When a document or a field is missing, the value from `founder.ts` shows
instead.
