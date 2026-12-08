export default async ({ page, w, fs, dir }) => {
  await page.evaluate(fs.readFileSync(dir + 'seed.js', 'utf8'));
  console.log(await page.evaluate(() => window.__seed()));
  await page.reload({ waitUntil: 'networkidle0' }); await w(1500);
};
