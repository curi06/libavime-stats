const { chromium } = require('playwright-core');
const B = 'http://localhost:3931';
const check = (d, ok, x = '') => console.log(ok ? '✅' : '❌', d, ok ? '' : '→ ' + String(x).slice(0, 200));
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await p.goto(`${B}/libavime/equipos/gladiadores?partido=32`); await p.waitForTimeout(5000);
  const eq = (await p.locator('div', { hasText: /^FALTAS/i }).filter({ hasText: 'partido anotado' }).first().innerText()).replace(/\s+/g, ' ');
  check('Equipo: 20.0 faltas por partido (1 partido anotado)', eq.includes('20.0') && eq.includes('1 partido anotado'), eq);
  await p.goto(`${B}/libavime/jugadores/${process.env.SLUG}`); await p.waitForTimeout(5000);
  const fpg = (await p.locator('text=FPG').first().locator('xpath=..').innerText()).replace(/\s+/g, ' ');
  check('Jugador: 5.0 FPG', fpg.includes('5.0'), fpg);
  await p.goto(`${B}/libavime/estadisticas`); await p.waitForTimeout(7000);
  const fila = (await p.locator('tbody tr', { hasText: 'Diomedes' }).first().innerText()).replace(/\s+/g, ' ');
  check('Estadísticas: Diomedes con FPG 5.0', /5\.0$/.test(fila.trim()), fila);
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
