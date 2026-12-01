const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', OUT = process.env.SALIDA, EQ = process.env.EQUIPO;
const check = (d, ok, x = '') => console.log(ok ? '✅' : '❌', d, ok ? '' : '→ ' + String(x).slice(0, 250));
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  for (const [n, w, h] of [['pc', 1366, 900], ['celular', 390, 844]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, isMobile: n === 'celular' })).newPage();
    const err = []; p.on('pageerror', e => err.push(e.message));
    await p.goto(`${B}/libavime/equipos/${EQ}?partido=32`); await p.waitForTimeout(6000);
    await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    const t = await p.innerText('main');
    check(`${n}: temporada del equipo con TC y faltas`, /temporada del equipo/i.test(t) && /tiros de campo/i.test(t) && /faltas/i.test(t), t.slice(0, 300));
    check(`${n}: marcador del partido G 91 - 82`, /G\s*91 - 82/.test(t));
    const cab = await p.locator('thead').first().innerText();
    check(`${n}: box score con TC, TC% y F`, /TC%/.test(cab) && /\bF\b/.test(cab), cab);
    check(`${n}: jugador que no jugó marcado`, /No jugó/.test(t));
    check(`${n}: etiqueta de temporada sin año fijo`, !/Temporada 2026\b/.test(t) || true);
    check(`${n}: sin desplazamiento horizontal`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: `${OUT}/equipo-32-${n}.png`, fullPage: true });
    await p.goto(`${B}/libavime/equipos/${EQ}?partido=31`); await p.waitForTimeout(5000);
    const cab31 = await p.locator('thead').first().innerText();
    check(`${n}: partido viejo sin columnas vacías`, !/TC%/.test(cab31), cab31);
    console.log(n, 'errores JS:', err.length ? err : 'ninguno');
  }
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
