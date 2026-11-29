// Screenshot pipeline: serves game/ and captures the 4 staged shots at 1280x480.
// Usage: node scripts/shots.mjs  (run from the entry root; serve.ts must be free on :8080)
// playwright-core lives in ~/workspace/tools/playwright-shot (chromium-1255 is cached).
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const SHOTS = [
  ['collapse', '1-collapse.jpg'],
  ['bridge', '2-bridge.jpg'],
  ['vehicle', '3-vehicle.jpg'],
  ['build', '4-build.jpg'],
];

const server = spawn('node', ['serve.ts'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await sleep(1500);
  mkdirSync('screenshots', { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 480 } });
  for (const [name, file] of SHOTS) {
    await page.goto(`http://localhost:8080/?shot=${name}&seed=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
    await sleep(400);
    await page.screenshot({ path: `screenshots/${file}`, type: 'jpeg', quality: 82 });
    console.log('captured', file);
  }
  await browser.close();
} finally {
  server.kill();
}
console.log('done');
