const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', OUT = process.env.SALIDA, LIGA = process.env.LIGA;
const TIPOS = (process.env.TIPOS || 'Jugador,Líderes,Posiciones,Destacados de la jornada,Candidatos MVP,Finales,Ruta a la final (calendario)').split(',');
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await p.goto(B + '/login');
  await p.fill('input[type=email]', process.env.CORREO); await p.fill('input[type=password]', process.env.CLAVE);
  await p.click('button[type=submit]'); await p.waitForTimeout(6000);
  await p.goto(`${B}/${LIGA}/admin/instagram`); await p.waitForTimeout(9000);
  await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  for (const [i, t] of TIPOS.entries()) {
    await p.locator('button', { hasText: new RegExp('^' + t.replace(/[()]/g, '\\$&') + '$') }).first().click(); await p.waitForTimeout(2500);
    const arte = p.locator('div[style*="arena-mvp"]').first();
    await arte.screenshot({ path: `${OUT}/${LIGA}-${i}.png` }).catch(e => console.log('sin captura', t, e.message.slice(0, 100)));
    const vars = await arte.evaluate(el => el.style.getPropertyValue('--ig-07152e') || '(original)').catch(() => '?');
    console.log(t, '→ fondo', vars);
  }
  // Descarga de la imagen (exportación real con html-to-image)
  const boton = p.locator('button', { hasText: /Descargar/ }).first();
  if (await boton.count()) {
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }).catch(() => null), boton.click()]);
    if (d) { await d.saveAs(`${OUT}/${LIGA}-descarga.png`); console.log('descarga OK'); } else console.log('sin descarga');
  }
  console.log('errores JS:', errores.length ? errores : 'ninguno');
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
