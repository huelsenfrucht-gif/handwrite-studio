// node run.mjs <out.png> <device: ipad|phone> <actions.js> — opens the dev app, runs the actions, saves a screenshot.
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const [out, device = 'ipad', actionsFile] = process.argv.slice(2);
const dir = new URL('.', import.meta.url).pathname;
const view = device === 'phone' ? { width: 402, height: 874, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : { width: 1376, height: 1032, deviceScaleFactor: 2, hasTouch: true };
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: dir + 'profile-' + device, args: ['--lang=de-DE', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport(view);
if (device === 'phone') await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148');
else await page.setUserAgent('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148');
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.evaluateOnNewDocument(() => { if (!sessionStorage.getItem('k')) { localStorage.removeItem('hs-tabs'); sessionStorage.setItem('k', '1'); } });
await page.goto('http://localhost:5173/?ads', { waitUntil: 'networkidle0' });
const w = ms => new Promise(r => setTimeout(r, ms));
await w(1200);
await page.addStyleTag({ content: '.coverage-warning,.ex-warn,[data-sonner-toaster]{display:none!important} .hs-wallet *{animation:none!important}' });
const ctx = { page, w, fs, dir };
if (actionsFile) { const fn = (await import(dir + actionsFile + '?' + Date.now())).default; await fn(ctx); }
await w(900);
if (out && out !== '-') await page.screenshot({ path: out });
await browser.close();
