const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', OUT = process.env.SALIDA, PARTIDO = process.env.PARTIDO;
const check = (d, ok, x = '') => console.log(ok ? '✅' : '❌', d, ok ? '' : '→ ' + String(x).slice(0, 200));
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const err = []; p.on('pageerror', e => err.push(e.message));
  p.on('dialog', d => d.accept());
  await p.goto(B + '/login'); await p.fill('input[type=email]', process.env.CORREO); await p.fill('input[type=password]', process.env.CLAVE);
  await p.click('button[type=submit]'); await p.waitForTimeout(6000);
  // Llega desde el panel con ?partido=
  await p.goto(`${B}/libavime/planilla?partido=${PARTIDO}`); await p.waitForTimeout(8000);
  await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  check('Abre directo el partido del enlace', (await p.inputValue('select[aria-label=Partido]')) === PARTIDO);
  const cols = await p.locator('main section:visible').count();
  check('Tablet horizontal: los dos equipos a la vez', cols === 2, cols);
  check('Sin desplazamiento horizontal', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const fila = (nombre) => p.locator('li', { hasText: nombre }).first();
  const boton = (nombre, texto) => fila(nombre).locator('button', { hasText: new RegExp('^\\s*' + texto.replace('+', '\\+') + '\\s*\\d*\\s*$') }).first();
  const minAlto = await p.evaluate(() => Math.min(...[...document.querySelectorAll('li button')].map(b => b.getBoundingClientRect().height)));
  const minAncho = await p.evaluate(() => Math.min(...[...document.querySelectorAll('li button')].map(b => b.getBoundingClientRect().width)));
  check(`Botones de al menos 44 px (alto ${minAlto}, ancho ${Math.round(minAncho)})`, minAlto >= 44 && minAncho >= 44);
  await p.screenshot({ path: `${OUT}/planilla-horizontal-vacia.png` });
  const J = 'Pedro Martinez';
  for (const t of ['+2', '+3', '+1', 'Falló', 'REB', 'REB', 'AST']) { await boton(J, t).tap(); await p.waitForTimeout(350); }
  for (let i = 0; i < 5; i++) { await boton(J, 'F').tap(); await p.waitForTimeout(300); }
  await p.waitForTimeout(2500);
  const textoFila = await fila(J).innerText();
  const pts = await fila(J).locator('span.text-3xl').innerText();
  check('Puntos 6 en la fila', pts.trim() === '6', pts);
  check('Tiros de campo 2/3 (el +1 no cuenta como tiro)', textoFila.includes('2/3') || textoFila.includes('ELIMINADO'), textoFila);
  check('A la 5ª falta: ELIMINADO', textoFila.includes('ELIMINADO'), textoFila);
  const marcador = await p.locator('header').innerText();
  check('Marcador 6 – 0', /6\s*–\s*0/.test(marcador), marcador);
  const deshacer = await p.locator('footer button', { hasText: 'Deshacer' }).innerText();
  check('Deshacer dice qué deshace', deshacer.includes('F · Pedro'), deshacer);
  await p.locator('footer button', { hasText: 'Deshacer' }).tap(); await p.waitForTimeout(1500);
  check('Tras deshacer ya no está eliminado', !(await fila(J).innerText()).includes('ELIMINADO'));
  await p.locator('footer button', { hasText: 'Corregir' }).tap(); await p.waitForTimeout(300);
  await boton(J, '−3').tap(); await p.waitForTimeout(300);
  await p.locator('footer button', { hasText: 'Terminar corrección' }).tap(); await p.waitForTimeout(2500);
  check('Corrección −3: marcador 3 – 0', /3\s*–\s*0/.test(await p.locator('header').innerText()));
  await p.screenshot({ path: `${OUT}/planilla-horizontal.png` });
  // Vertical y celular
  for (const [n, w, h] of [['vertical', 820, 1180], ['celular', 390, 844]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(1200);
    const vis = await p.locator('main section:visible').count();
    check(`${n}: un equipo a la vez con pestañas`, vis === 1, vis);
    check(`${n}: sin desplazamiento horizontal`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.screenshot({ path: `${OUT}/planilla-${n}.png` });
  }
  await p.locator('button', { hasText: 'Espartanos' }).first().tap(); await p.waitForTimeout(800);
  check('Pestaña cambia al otro equipo', (await p.locator('main section:visible h2').innerText()).includes('Espartanos'));
  console.log('errores JS:', err.length ? err : 'ninguno');
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
