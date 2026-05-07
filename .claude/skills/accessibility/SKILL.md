---
name: accessibility
description: Audit and improve web accessibility following WCAG 2.2 — use when asked to improve a11y, add screen reader support, keyboard navigation, or WCAG compliance on any ZVONK surface (popup, sidebar, dashboard).
license: MIT (addyosmani/web-quality-skills)
---

# Accessibility (a11y) — WCAG 2.2

## POUR Principles

| Principle | Description |
|---|---|
| **P**erceivable | Content reachable through different senses |
| **O**perable | Interface works for all users |
| **U**nderstandable | Content and UI are clear |
| **R**obust | Works with assistive technologies |

Target: **WCAG 2.2 AA** (legal requirement in many jurisdictions)

## Critical Rules

### Images
```html
<img src="chart.png" alt="Bar chart showing 40% increase in Q3 sales">
<img src="decorative.png" alt="" role="presentation"> <!-- decorative -->
<button aria-label="Open menu"><svg aria-hidden="true">...</svg></button>
```

### Color contrast
- Normal text: **4.5:1** minimum
- Large text (≥18px or ≥14px bold): **3:1**
- UI components: **3:1**
- Never rely on color alone — always add icon + text for errors

### Keyboard
```html
<!-- Always prefer native elements -->
<button onclick="action()">Click</button>   <!-- ✅ handles Enter/Space -->
<div onclick="action()">Click</div>         <!-- ❌ not focusable -->
```

```css
/* Never remove focus — use :focus-visible */
:focus { outline: none; }
:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
```

### Focus not obscured (new in 2.2)
```css
:focus { scroll-margin-top: 80px; scroll-margin-bottom: 60px; }
```

### Target size (new in 2.2)
```css
button, [role="button"] { min-width: 44px; min-height: 44px; }
```

### Forms
```html
<label for="email">Email</label>
<input id="email" aria-invalid="true" aria-describedby="email-error">
<span id="email-error" role="alert">Please enter a valid email</span>
```

### Reduced motion
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

### Auth (new in 2.2)
```html
<!-- Allow paste in password fields — always -->
<input type="password" autocomplete="current-password">
```

## ZVONK-Specific Checks

- Shadow DOM sidebar: ensure focus trap on open, restore focus on close
- Keyboard shortcut `Alt+C` (toggle chat) and `Alt+S` (save) — document in UI
- Bot selection dropdown: `role="combobox"` or native `<select>`
- Streaming AI responses: use `aria-live="polite"` region for incremental text
- FAB (floating action button): `aria-label`, `aria-expanded` state

## Testing

```bash
npx lighthouse http://localhost:3000 --only-categories=accessibility
npx axe http://localhost:3000
```

Manual checklist:
- [ ] Tab through entire page — logical order, no traps
- [ ] VoiceOver (Mac): Cmd+F5 to toggle, navigate with VO+Arrow
- [ ] 200% zoom: content usable, no horizontal scroll
- [ ] High contrast mode: all content visible
- [ ] Error states: announced to screen reader via `aria-live` or `role="alert"`
