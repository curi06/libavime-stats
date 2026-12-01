// Planilla sin internet: anota, corta la señal, sigue anotando, recupera.
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const B = 'http://localhost:3931', OUT = process.env.SALIDA, PARTIDO = process.env.PARTIDO;
const check = (d, ok, x = '') => console.log(ok ? '✅' : '❌', d, ok ? '' : '→ ' + String(x).slice(0, 250));
const sql = (q) => JSON.parse(execFileSync('bash', [process.env.SQL, '-c', q]).toString());
const enBase = () => sql(`select coalesce(sum(e.puntos),0)::int pts, count(*)::int filas from estadisticas_partido e where e.partido_id=${PARTIDO}`)[0];
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await b.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); const err = []; p.on('pageerror', e => err.push(e.message)); p.on('dialog', d => { console.log('   aviso:', d.message().split('\n')[0]); d.accept(); });
  await p.goto(B + '/login'); await p.fill('input[type=email]', process.env.CORREO); await p.fill('input[type=password]', process.env.CLAVE);
  await p.click('button[type=submit]'); await p.waitForTimeout(6000);
  await p.goto(`${B}/libavime/planilla?partido=${PARTIDO}`); await p.waitForTimeout(8000);
  await p.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
  const fila = (n) => p.locator('li', { hasText: n }).first();
  const btn = (n, t) => fila(n).locator('button', { hasText: new RegExp('^\\s*' + t.replace('+', '\\+') + '\\s*\\d*\\s*$') }).first();
  const marcador = async () => (await p.locator('header').innerText()).match(/(\d+)\s*–\s*(\d+)/)?.slice(1).join('-');

  // 1. Con internet
  await btn('Pedro Martinez', '+2').tap(); await p.waitForTimeout(2500);
  check('Con internet: se guarda (2 pts en la base)', enBase().pts === 2, JSON.stringify(enBase()));

  // 2. Se corta la señal
  await ctx.setOffline(true); await p.waitForTimeout(500);
  for (const [j, t] of [['Pedro Martinez', '+3'], ['Ricky Mendez', '+2'], ['Ricky Mendez', 'REB'], ['Pedro Martinez', '+1']]) { await btn(j, t).tap(); await p.waitForTimeout(400); }
  await p.waitForTimeout(2000);
  const chip = await p.locator('header').innerText();
  check('Sin internet: avisa y cuenta lo que falta subir', /Sin internet · 2 por subir/.test(chip), chip);
  check('Sin internet: el marcador en pantalla sigue (8-0)', (await marcador()) === '8-0', await marcador());
  check('Sin internet: la base todavía tiene solo 2 pts', enBase().pts === 2, JSON.stringify(enBase()));
  await p.screenshot({ path: `${OUT}/sin-internet.png` });

  // 3. Intentar finalizar sin señal: no deja
  await p.locator('footer button', { hasText: 'Finalizar' }).tap(); await p.waitForTimeout(2500);
  check('Sin internet: no deja finalizar', sql(`select estado from partidos where id=${PARTIDO}`)[0].estado !== 'Finalizado');

  // 4. Vuelve la señal: sube solo
  await ctx.setOffline(false); await p.waitForTimeout(7000);
  check('Vuelve la señal: todo subido (8 pts, 2 jugadores)', enBase().pts === 8 && enBase().filas === 2, JSON.stringify(enBase()));
  check('Marcador del partido actualizado en la base', sql(`select puntos_local from partidos where id=${PARTIDO}`)[0].puntos_local === 8);
  check('Chip vuelve a "Guardado"', /● Guardado/.test(await p.locator('header').innerText()));

  // 5. Sin señal y se cierra la página: se recupera al volver a abrir
  await ctx.setOffline(true);
  await btn('Ricky Mendez', '+3').tap(); await p.waitForTimeout(800);
  await btn('Ricky Mendez', 'AST').tap(); await p.waitForTimeout(800);
  await p.close({ runBeforeUnload: false });
  await ctx.setOffline(false);
  check('Página cerrada sin señal: la base no tiene esas jugadas', enBase().pts === 8);
  const p2 = await ctx.newPage(); p2.on('dialog', d => d.accept());
  await p2.goto(`${B}/libavime/planilla?partido=${PARTIDO}`); await p2.waitForTimeout(10000);
  check('Al reabrir: recupera y sube las jugadas guardadas (11 pts)', enBase().pts === 11, JSON.stringify(enBase()));
  const ricky = sql(`select e.puntos, e.asistencias from estadisticas_partido e join jugadores j on j.id=e.jugador_id where e.partido_id=${PARTIDO} and j.nombre like 'Ricky M%'`)[0];
  check('Ricky: 5 pts y 1 AST', ricky.puntos === 5 && ricky.asistencias === 1, JSON.stringify(ricky));
  console.log('errores JS:', err.length ? err : 'ninguno');
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
