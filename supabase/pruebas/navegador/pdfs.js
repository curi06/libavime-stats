const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', OUT = process.env.SALIDA;
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const p = await (await b.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true })).newPage();
  const err = []; p.on('pageerror', e => err.push(e.message)); p.on('dialog', d => { console.log('AVISO:', d.message()); d.dismiss(); });
  await p.goto(`${B}/libavime/estadisticas`); await p.waitForTimeout(8000);
  for (const fase of ['Finales', 'Serie Regular']) {
    await p.locator('button', { hasText: new RegExp(`^\\s*${fase}`) }).first().click(); await p.waitForTimeout(4000);
    const botones = p.locator('button', { hasText: /PDF/i });
    const n = await botones.count();
    for (let i = 0; i < n; i++) {
      const texto = (await botones.nth(i).innerText()).trim().replace(/\s+/g, ' ');
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }).catch(() => null), botones.nth(i).click()]);
      if (!d) { console.log('sin descarga:', texto); continue; }
      const nombre = `${fase.replace(' ', '')}-${i}.pdf`;
      await d.saveAs(`${OUT}/${nombre}`);
      console.log(fase, '·', texto, '→', nombre);
    }
  }
  console.log('errores JS:', err.length ? err : 'ninguno');
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
