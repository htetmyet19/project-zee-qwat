# Design system: Thanaka theme

This replaces the teal palette in *Design System v1*. The layout, sizes and component rules from v1 still apply. Only the colours changed.

**Mood:** warm, homely, local; calm, professional, minimal.

## Source of truth

All colours, sizes and fonts live in **[`frontend/styles/theme.css`](../../frontend/styles/theme.css)**. Use the CSS variables, never hard-coded hex values. To see the theme on sample screens, open [`theme-chooser.html`](theme-chooser.html) in a browser and pick **Thanaka**.

## Palette

| Token | Hex | Use |
|---|---|---|
| `--brand-primary` | `#85550f` | Primary buttons, links, focus ring |
| `--brand-hover` | `#6e460c` | Hover/pressed state of primary |
| `--brand-dark` / `--text-primary` | `#3a2a14` | Headings and body text |
| `--text-secondary` | `#6a573b` | Secondary text, captions |
| `--background` | `#fbf5e6` | Page background |
| `--surface` | `#fffdf8` | Cards, sidebar, header, tables |
| `--brand-accent` / `--active-bg` | `#f7e6bd` | Selected nav item, highlights |
| `--accent` | `#a9dbd1` | Small secondary highlights only |
| `--border` | `#e7d9bb` | Dividers and card outlines |
| `--input-border` | `#9c8459` | Form field borders |

## Status colours

| Status | Text | Background | Meaning |
|---|---|---|---|
| success | `#1d6b3c` | `#dff2e4` | Approved, paid, present |
| warning | `#7a4b00` | `#fdeecb` | Pending, late |
| error | `#a5281f` | `#fbe1dd` | Rejected, overdue, absent |
| info | `#3c4f9a` | `#e3e8fa` | Scheduled, excused, information |
| neutral | `#6a573b` | `#f1ead9` | Inactive, draft |

Always pair a status colour with text or an icon. Never use colour alone.

## Accessibility

Every text colour pair above meets WCAG AA (contrast ≥ 4.5:1). The lowest is success text at 5.6:1. `--border` is too light (1.4:1) to mark the edge of a form field on its own: use `--input-border` for inputs, checkboxes and selects. Check keyboard focus is visible on every interactive element.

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

## Still to decide

- **Font:** the theme chooser uses Figtree, while v1 specifies Inter. This file uses Inter. Changing it is a one-line edit to `--font-family`.
- **Chart palette:** define it when the first dashboard is built.
