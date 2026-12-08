import puppeteer from 'puppeteer-core';
const dir = new URL('.', import.meta.url).pathname;
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const p = await b.newPage(); await p.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });
await p.goto('file://' + dir + 'worksheet.html'); await p.screenshot({ path: dir + 'worksheet.png' }); await b.close();
