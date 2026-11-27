const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', OUT = process.env.SALIDA;
const check = (d, ok, x = '') => console.log(ok ? '✅' : '❌', d, ok ? '' : '→ ' + String(x).slice(0, 200));
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  for (const [n, w, h] of [['pc', 1366, 900], ['celular', 390, 844]]) {
    const p = await (await b.newContext({ viewport: { width: w, height: h }, isMobile: n === 'celular' })).newPage();
    const err = []; p.on('pageerror', e => err.push(e.message));
    for (const id of ['32', '31']) {
      await p.goto(`${B}/libavime/resultados/${id}`); await p.waitForTimeout(5000);
      await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
      const t = await p.innerText('main');
      const cab = await p.locator('thead').first().innerText();
      if (id === '32') {
        check(`${n}: partido completo con TC, TC% y F`, /TC%/.test(cab) && /\bF\b/.test(cab), cab);
        check(`${n}: marcador 91 - 82 y ganador`, t.includes('91') && t.includes('82') && t.includes('GANADOR'));
        check(`${n}: figuras del partido`, /máximo anotador/i.test(t) && /máximo reboteador/i.test(t));
        check(`${n}: jugadores que no jugaron marcados`, t.includes('No jugó'));
        check(`${n}: eliminado por faltas`, t.includes('Eliminado por faltas'));
      } else {
        const ptsVisible = await p.locator('thead th', { hasText: /^PTS$/ }).first().evaluate(e => e.getBoundingClientRect().right <= innerWidth);
        check(`${n}: la columna PTS se ve sin desplazar`, ptsVisible);
        check(`${n}: partido viejo sin columnas vacías`, !/TC%/.test(cab) && t.includes('se anotó sin tiros'), cab);
      }
      check(`${n}: sin desplazamiento horizontal de la página`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.screenshot({ path: `${OUT}/box-${id}-${n}.png`, fullPage: true });
    }
    console.log(n, 'errores JS:', err.length ? err : 'ninguno');
  }
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
