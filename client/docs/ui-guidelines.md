# UI guidelines

Short rules for every page. Tokens live in `src/styles/variables.css` (mirrored for MUI in `src/theme/theme.js`); shared components in `src/components/common/`.

## Foundation
- **Type:** one family (Inter, system fallback). Scale: `--text-xs … --text-2xl`. **Spacing:** 4px base, use `--space-*`. **Radius:** `--radius-sm/md`. **Elevation:** only popovers, dialogs, drawers.
- **Colour:** brand blue/gold from the GUC palette. Use semantic tokens (`--success/--warning/--error/--info` + `-bg/-border`) for status; text/background pairs are AA. Never rely on colour alone: chips always carry a label.
- **Focus:** one global `:focus-visible` ring. Don't remove outlines. Light and dark tokens must stay in parity (`[data-theme='dark']`).
- **Motion:** 150-250ms, `--ease-out`, transform/opacity only. `prefers-reduced-motion` disables it globally.

## Interaction rules
1. **No hover-only interactions.** Every hover reveal needs a tap/focus equivalent. Hover styles go inside `@media (hover: hover)`. Touch targets are at least 44px (`--touch-min`).
2. **Popups are rare.** Use a dialog only for destructive/irreversible confirmations (`ConfirmDialog`) or a short focused form (`Modal`). Everything else is inline, a `SidePanel`, or its own page. Prefer toasts (`useToast().notify`) to alert modals; never `window.alert/confirm` for new code.
3. **Fewest clicks.** Inline edit, sensible defaults, remember filters, keyboard accessible, Enter submits forms.
4. **No horizontal page scroll.** Wide data uses `DataTable` (stacked rows under 640px, "View more" instead of endless lists) or scrolls inside its own container. Keep vertical scroll low: compact density, tabs/accordions for secondary content, sticky action bars (`.modal-footer` is sticky).
5. **Cards only for comparisons or distinct objects.** Not on profile pages, forms or plain lists: use sections, dividers, tables.
6. **Design every state:** empty (`EmptyState`), loading (`LoadingSkeleton`), error (`ErrorState`), disabled, long text/overflow (`overflow-wrap`), 0/1/many items, and the 401/403/404/offline screens (`StatusPage`, offline banner in the shell).
7. **One primary action per page**, placed in the page header (top right on desktop, top of content on phones), visible without scrolling.

## Shell
Top bar (menu, brand, notifications, account menu) + grouped, role-aware side navigation. The side nav collapses via the menu button on desktop and becomes a drawer below 900px. Breadcrumbs show the current location. Navigation lists live in `AppShell.jsx` (`ROLE_LINKS`): add `group` when adding a link.

## Shared components
`Button` (primary/secondary/danger/ghost, `loading`), `Badge`, `StatusChip`, `FormField` (label + hint + error wired with aria), `DataTable`, `EmptyState`/`ErrorState`/`LoadingSkeleton`, `ToastProvider`/`useToast`, `ConfirmDialog`, `Modal`, `SidePanel`, `StatusPage`.

## Responsive and a11y
Design from 360px up. Semantic HTML (landmarks, headings in order), labelled controls, alt text on images, logical tab order, skip link to `#main-content`.
