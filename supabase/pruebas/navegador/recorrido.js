// Recorre todas las páginas de una liga (no LIBAVIME) buscando lo que se
// "cuela" de otra liga: enlaces que salen de la liga, textos de LIBAVIME,
// imágenes rotas, errores y desbordes en celular.
const { chromium } = require('playwright-core');
const B = 'http://localhost:3931', L = process.env.LIGA, OUT = process.env.SALIDA;
const PLATAFORMA = /^\/(login|cuenta|ligas|registro|quinteto|bienvenida|plataforma|reset-password)?(\/|$|\?)/;
const PROHIBIDO = /LIBAVIME|Gladiadores|Vikingos|Titanes|Espartanos|Visitadores|Emmi De La Cruz/;
(async () => {
  const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto(B + '/login'); await p.fill('input[type=email]', process.env.CORREO); await p.fill('input[type=password]', process.env.CLAVE);
  await p.click('button[type=submit]'); await p.waitForTimeout(6000);
  const pendientes = ['', '/equipos', '/jugadores', '/estadisticas', '/calendario', '/clasificacion', '/resultados', '/mvp', '/planilla',
    '/admin', '/admin/jugadores', '/admin/equipos', '/admin/partidos', '/admin/estadisticas', '/admin/instagram', '/admin/miembros',
    '/admin/temporadas', '/admin/configuracion', '/admin/encuadres'].map(r => `/${L}${r}`);
  const vistas = new Set(); const problemas = [];
  while (pendientes.length) {
    const ruta = pendientes.shift(); if (vistas.has(ruta)) continue; vistas.add(ruta);
    const err = []; const onErr = e => err.push(e.message); p.on('pageerror', onErr);
    const r = await p.goto(B + ruta).catch(e => ({ status: () => 'ERR ' + e.message.slice(0, 60) }));
    await p.waitForTimeout(ruta.includes('/admin/instagram') || ruta.endsWith('/estadisticas') ? 7000 : 4500);
    const info = await p.evaluate(({ L, prohibido }) => {
      const re = new RegExp(prohibido);
      const enlaces = [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'));
      const texto = document.body.innerText;
      const coincidencias = [...new Set((texto.match(new RegExp(prohibido, 'g')) || []))];
      const rotas = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith('data:')).map(i => i.getAttribute('src'));
      return { enlaces, coincidencias, rotas, ancho: document.documentElement.scrollWidth, n404: /404|no encontrad/i.test(document.title + texto.slice(0, 300)) };
    }, { L, prohibido: PROHIBIDO.source });
    p.off('pageerror', onErr);
    const fuera = info.enlaces.filter(h => h.startsWith('/') && !h.startsWith(`/${L}/`) && h !== `/${L}` && !h.startsWith(`/${L}?`) && !PLATAFORMA.test(h) && !h.startsWith('/_next'));
    const linea = [];
    const st = typeof r?.status === 'function' ? r.status() : '?';
    if (st !== 200) linea.push(`estado ${st}`);
    if (info.n404) linea.push('parece "no encontrado"');
    if (fuera.length) linea.push(`enlaces fuera de la liga: ${[...new Set(fuera)].slice(0, 5).join(', ')}`);
    if (info.coincidencias.length) linea.push(`texto de otra liga: ${info.coincidencias.join(', ')}`);
    if (info.rotas.length) linea.push(`imágenes rotas: ${[...new Set(info.rotas)].slice(0, 3).join(', ')}`);
    if (info.ancho > 392) linea.push(`desborda en celular (${info.ancho}px)`);
    if (err.length) linea.push(`errores JS: ${err.slice(0, 2).join(' | ').slice(0, 160)}`);
    console.log(linea.length ? '❌' : '✅', ruta, linea.length ? '\n     ' + linea.join('\n     ') : '');
    if (linea.length) problemas.push(ruta);
    // Se siguen los detalles (un equipo, un jugador, un resultado) de la liga.
    for (const h of info.enlaces) {
      const limpio = h.split('#')[0];
      if (/^\/[^/]+\/(equipos|jugadores|resultados)\/[^/?]+$/.test(limpio) && limpio.startsWith(`/${L}/`) && ![...vistas, ...pendientes].some(v => v.split('/').slice(0, 3).join('/') === limpio.split('/').slice(0, 3).join('/') && v.split('/').length === 4)) pendientes.push(limpio);
    }
    if (OUT && !ruta.includes('/admin')) await p.screenshot({ path: `${OUT}/${ruta.replace(/\//g, '_') || 'portada'}.png`, fullPage: true });
  }
  console.log(`\n${vistas.size} páginas · ${problemas.length} con algo que revisar`);
  await b.close();
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
