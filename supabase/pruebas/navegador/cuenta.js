const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', OUT = process.env.SALIDA;
const check = (d, ok, x = '') => console.log(ok ? '✅' : '❌', d, ok ? '' : '→ ' + String(x).slice(0, 200));
const CASOS = JSON.parse(process.env.CASOS); // [{correo, clave, espera, captura}]
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  for (const c of CASOS) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.goto(B + '/login' + (c.next ? `?next=${encodeURIComponent(c.next)}` : ''));
    await p.fill('input[type=email]', c.correo); await p.fill('input[type=password]', c.clave);
    await p.click('button[type=submit]'); await p.waitForTimeout(8000);
    const url = new URL(p.url()).pathname;
    check(`${c.correo.split('@')[0]} → ${c.espera}`, url === c.espera, url);
    if (c.texto) { const t = await p.innerText('body'); check(`  muestra "${c.texto}"`, t.includes(c.texto), t.slice(0, 200)); }
    if (c.captura) { await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' }); await p.screenshot({ path: `${OUT}/${c.captura}.png`, fullPage: true }); }
    if (c.elegir) { await p.locator('a', { hasText: c.elegir }).first().tap(); await p.waitForTimeout(6000); check(`  elegir ${c.elegir} → ${c.esperaEleccion}`, new URL(p.url()).pathname === c.esperaEleccion, p.url()); }
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  await p.goto(B + '/cuenta'); await p.waitForTimeout(4000);
  check('Sin sesión, /cuenta pide iniciar sesión', new URL(p.url()).pathname === '/login', p.url());
  await p.goto(B + '/ligas'); await p.waitForTimeout(4000);
  check('Listado de ligas cabe en el celular', await p.evaluate(() => document.documentElement.scrollWidth) <= 390);
  await p.screenshot({ path: `${OUT}/ligas.png`, fullPage: true });
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
