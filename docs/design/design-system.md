# Design system: Padauk theme

The team chose **Padauk** from the theme chooser. It replaces the teal palette in *Design System v1*. The layout, sizes and component rules from v1 still apply. Only the colours changed.

**Mood:** fresh, local, calm; professional and minimal. The green leaves and yellow flowers of the padauk tree, Myanmar's New Year flower.

## Source of truth

All colours, sizes and fonts live in **[`frontend/styles/theme.css`](../../frontend/styles/theme.css)**. Use the CSS variables, never hard-coded hex values. To see the theme on sample screens, open [`theme-chooser.html`](theme-chooser.html) in a browser and pick **Padauk**.

## Palette

| Token | Hex | Use |
|---|---|---|
| `--brand-primary` | `#35693a` | Primary buttons, links, focus ring |
| `--brand-hover` | `#2a5530` | Hover/pressed state of primary |
| `--brand-dark` / `--text-primary` | `#1f3320` | Headings and body text |
| `--text-secondary` | `#52634c` | Secondary text, captions |
| `--background` | `#f4f8ea` | Page background |
| `--surface` | `#ffffff` | Cards, sidebar, header, tables |
| `--brand-accent` / `--active-bg` | `#dfeed1` | Selected nav item, highlights |
| `--highlight` | `#f3c53c` | Padauk yellow: small highlights only, with `--on-highlight` text |
| `--border` | `#d7e2c6` | Dividers and card outlines |
| `--input-border` | `#7d8e70` | Form field borders |

`--highlight` was called `--accent` in the theme chooser. It was renamed because shadcn/ui uses `--accent` for hover backgrounds.

## Status colours

| Status | Text | Background | Meaning |
|---|---|---|---|
| success | `#1d6b3c` | `#dff2e4` | Approved, paid, present |
| warning | `#7a4b00` | `#fdeecb` | Pending, late |
| error | `#a5281f` | `#fbe1dd` | Rejected, overdue, absent |
| info | `#3c4f9a` | `#e3e8fa` | Scheduled, excused, information |
| neutral | `#52634c` | `#edf1e6` | Inactive, draft |

Always pair a status colour with text or an icon. Never use colour alone. This matters more with Padauk, because the success green is close to the brand green: a "Paid" badge must say "Paid", not just be green.

## Accessibility

Every text colour pair above meets WCAG AA (contrast ≥ 4.5:1). The lowest is success text at 5.6:1. `--border` is too light (1.35:1) to mark the edge of a form field on its own: use `--input-border` for inputs, checkboxes and selects. Check keyboard focus is visible on every interactive element.

## Layout and components (unchanged from v1)

| Property | Value | Property | Value |
|---|---|---|---|
| English font | Inter | Burmese font | Noto Sans Myanmar |
| Sidebar | 256 px | Header | 64 px |
| Button height | 40 px | Button radius | 8 px |
| Card padding | 24 px | Card radius | 12 px |
| Page heading | 24–28 px | Section heading | 18–20 px |
| Body / table | 14 px | Caption | 12 px |
| Spacing | 4, 8, 12, 16, 24, 32 px | Icons | Lucide React |
| Shadows | Minimal | Animation | 150–200 ms |

One shared light-mode layout for all five portals: navigation and metrics change by role, visual components don't.

Reuse the shared components: Sidebar, Header, DashboardLayout, Button, DataTable, StatCard, StatusBadge, FormInput, Modal, SearchBar, Pagination, Loading, EmptyState. Avoid module-specific colours, gradients, neon effects and heavy shadows. Check that both Burmese and English text render correctly. The company logo stays unchanged.

## Logo

The full logo (poster, with text) lives in [`zeeqwat-logo.jpg`](zeeqwat-logo.jpg); the app uses the owl outline mark from the theme chooser (`frontend/components/brand/Logo.tsx`, `frontend/app/icon.svg`), in `--brand-primary` with `--highlight` eyes.

## Still to decide

- **Font:** the theme chooser uses Figtree, while v1 specifies Inter. This file uses Inter. Changing it is a one-line edit to `--font-family`.
- **Chart palette:** define it when the first dashboard is built.
