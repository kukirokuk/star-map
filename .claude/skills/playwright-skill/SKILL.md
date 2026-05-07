---
name: playwright-skill
description: Complete browser automation with Playwright — auto-detects dev servers, writes test scripts to /tmp, tests pages, fills forms, captures screenshots, validates UX, tests login flows, checks links. Use when testing ZVONK web surfaces or automating browser interactions.
license: MIT (lackeyjb/playwright-skill)
---

# Playwright Browser Automation

General-purpose browser automation. Writes custom Playwright scripts for any task.

## Workflow (always in this order)

1. **Detect dev servers first** (for localhost testing):
   ```bash
   node -e "
   const net = require('net');
   const ports = [3000,3001,5173,8000,8080,8888];
   Promise.all(ports.map(p => new Promise(r => {
     const s = net.createConnection(p,'localhost');
     s.on('connect',()=>{s.destroy();r(p)});
     s.on('error',()=>r(null));
   }))).then(open => console.log(open.filter(Boolean)));
   "
   ```
2. **Write scripts to `/tmp`** — never to project directory
3. **Use `headless: false`** by default (visible browser)
4. **Parameterize URLs** at the top of every script

## Core Script Template

```javascript
// /tmp/playwright-test-zvonk.js
const { chromium } = require('playwright');
const TARGET_URL = 'http://localhost:3000'; // detected or user-provided

(async () => {
  const browser = await chromium.launch({ headless: false, slowMo: 50 });
  const page = await browser.newPage();

  try {
    await page.goto(TARGET_URL);
    await page.waitForLoadState('networkidle');

    await page.screenshot({ path: '/tmp/screenshot.png', fullPage: true });
    console.log('Screenshot saved to /tmp/screenshot.png');
  } catch (e) {
    console.error('Error:', e.message);
  } finally {
    await browser.close();
  }
})();
```

Run: `node /tmp/playwright-test-zvonk.js`

## ZVONK Auth Pattern

```javascript
// Never fill login form in automation — use localStorage
await page.goto('/dashboard.html');
await page.evaluate(
  token => localStorage.setItem('token', token),
  process.env.TEST_TOKEN
);
await page.reload();
await page.waitForLoadState('networkidle');

// SPA navigation: hash routes, not sidebar clicks
await page.goto('/dashboard.html#ai-agent');
```

## Extension Testing

```javascript
// MUST use Playwright's bundled Chromium — Chrome 147+ blocks --load-extension
const { chromium } = require('playwright');
const path = require('path');

const extPath = path.resolve(__dirname, '../../extension');
const ctx = await chromium.launchPersistentContext('/tmp/zvonk-test', {
  headless: false,
  args: [
    `--disable-extensions-except=${extPath}`,
    `--load-extension=${extPath}`,
  ],
});
```

## Common Patterns

### Responsive test
```javascript
for (const [w, h, name] of [[1920,1080,'desktop'],[768,1024,'tablet'],[375,667,'mobile']]) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(TARGET_URL);
  await page.screenshot({ path: `/tmp/${name}.png`, fullPage: true });
}
```

### Form interaction (PinchTab workaround)
```javascript
// In Playwright: fill() works fine (PinchTab fill is broken, not Playwright)
await page.locator('#email').fill('user@example.com');
await page.locator('#password').fill('secret');
await page.locator('button[type=submit]').click();
```

### SSE / streaming response capture
```javascript
page.on('response', async r => {
  if (r.url().includes('/api/v1/chat')) {
    const body = await r.text();
    console.log('Stream:', body.slice(0, 200));
  }
});
```

## Wait Strategies (never use fixed timeouts)

```javascript
await page.waitForURL('**/dashboard');           // after redirect
await page.waitForSelector('.loaded');           // element appears
await page.waitForLoadState('networkidle');      // JS settled
await page.waitForFunction(() => window.__ready); // custom signal
```
