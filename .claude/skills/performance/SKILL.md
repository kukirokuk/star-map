---
name: performance
description: Optimize web performance — use when asked to speed up ZVONK dashboard/sidebar, reduce load time, improve Core Web Vitals, or optimize bundle size. Covers images, JS, fonts, caching, and runtime patterns.
license: MIT (addyosmani/web-quality-skills)
---

# Web Performance Optimization

## Targets

| Metric | Target |
|---|---|
| LCP | < 2.5s |
| FCP | < 1.8s |
| TBT | < 200ms |
| Total page weight | < 1.5 MB |
| JS (compressed) | < 300 KB |

## Critical Rendering Path

```html
<!-- Preconnect to required origins -->
<link rel="preconnect" href="https://fonts.googleapis.com">

<!-- Preload LCP image -->
<link rel="preload" href="/hero.webp" as="image" fetchpriority="high">

<!-- Critical CSS inline, non-critical deferred -->
<style>/* above-fold only */</style>
<link rel="preload" href="/styles.css" as="style" onload="this.rel='stylesheet'">
```

## JavaScript

```html
<script defer src="/app.js"></script>          <!-- preferred -->
<script async src="/analytics.js"></script>    <!-- independent scripts -->
<script type="module" src="/app.mjs"></script> <!-- deferred by default -->
```

```javascript
// Tree shaking — import only what you need
import debounce from 'lodash/debounce';        // ✅
import _ from 'lodash'; _.debounce(...)        // ❌ whole library
```

## Images

```html
<picture>
  <source type="image/avif" srcset="hero-800.avif 800w, hero-1200.avif 1200w">
  <source type="image/webp" srcset="hero-800.webp 800w, hero-1200.webp 1200w">
  <img src="hero-800.jpg" width="1200" height="600" alt="Hero"
       fetchpriority="high" loading="eager"> <!-- LCP image: eager + high priority -->
</picture>

<!-- Below-fold -->
<img src="product.webp" loading="lazy" decoding="async" alt="Product">
```

## Fonts

```css
@font-face {
  font-family: 'Outfit';
  src: url('/fonts/outfit.woff2') format('woff2');
  font-display: swap;
  unicode-range: U+0000-00FF; /* Latin subset only */
}
```

```html
<link rel="preload" href="/fonts/outfit.woff2" as="font" type="font/woff2" crossorigin>
```

## Caching

```
# HTML — no cache
Cache-Control: no-cache, must-revalidate

# Hashed assets — forever
Cache-Control: public, max-age=31536000, immutable

# API responses
Cache-Control: private, max-age=0, must-revalidate
```

## Runtime Performance

```javascript
// Avoid layout thrashing — batch reads then writes
const heights = elements.map(el => el.offsetHeight);    // all reads
elements.forEach((el, i) => el.style.height = heights[i] + 'px'); // all writes

// Debounce scroll/resize
window.addEventListener('scroll', debounce(handler, 100));

// Animation — always use rAF
function animate() {
  // update
  requestAnimationFrame(animate);
}
requestAnimationFrame(animate);
```

## ZVONK-Specific

- Shadow DOM sidebar: lazy-load after FAB click, not on page load
- AI streaming: use `content-visibility: auto` on memory list items (long lists)
- Dashboard JS: code-split by route (`#ai-agent`, `#memories`, `#settings`)
- Extension popup: target < 50KB total — popup load must feel instant
- Service worker: cache-first for static assets, network-first for API

## Measurement

```bash
npx lighthouse http://localhost:3000 --output html --output-path /tmp/report.html
```
