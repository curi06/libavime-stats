# Pruebas con navegador (solo proyecto de PRUEBAS)

Recorren el sitio como una persona real con Chrome automatizado.

Preparación (una vez, fuera del proyecto):

    mkdir -p /tmp/e2e && cd /tmp/e2e && npm init -y && npm install playwright-core@1.48.2

Antes: sitio en local contra pruebas en http://localhost:3931 y haber corrido
`aislamiento.py` y `plataforma.py` (crean las ligas y usuarios de prueba).

Orden (cada script imprime ✅/❌):

1. `crear.js` → equipos, jugadores y partido en /liga-nueva (CORREO, CLAVE).
2. `planilla-jugar.js` → anota y finaliza el partido (8-5).
3. `publico.js` → 9 páginas públicas (PARTIDO=<id del partido>).
4. `jugador-lista.js` → equipo nuevo y jugador elegido de la lista.
5. `fase4.js` → primeros pasos y temporadas (CORREO_ADMIN/CLAVE_ADMIN, CORREO_OTRO/CLAVE_OTRO).
6. `temporadas.js` → separación por temporadas (PARTIDO, T2026=<id temporada 2026>).
7. `reactivar.js` → volver a una temporada anterior.
8. `compartir.js` → títulos e imágenes al compartir (SALIDA=<carpeta para capturas>).
9. `invitacion.py` + `bienvenida.js` → invitación por enlace y creación de contraseña.
10. `records-main.js` → récords de LIBAVIME (URL=<página>).
11. `tema-instagram.js` → captura cada diseño de Instagram y descarga la imagen
    (LIGA=<slug>, SALIDA=<carpeta>). LIBAVIME debe verse con su azul y dorado; otra
    liga con colores propios, con los suyos.
12. `cuenta.js` → a dónde lleva el inicio de sesión a cada tipo de usuario
    (CASOS=<json con correo, clave y ruta esperada>).
13. `planilla-tablet.js` → planilla en tablet horizontal/vertical y celular: jugadas,
    tiros automáticos, 5ª falta, deshacer y corregir (PARTIDO=<id sin finalizar>).
14. `planilla-finalizar.js` → finalizar el partido desde el celular (PARTIDO=<id>).
    Después, devolver el partido a 'Programado' y borrar sus estadísticas.
15. `boxscore.js` → box score completo (partido 32 con tiros y faltas cargados) y
    uno viejo (31) sin columnas vacías, en computadora y celular.
16. `jugador-stats.js` → página del jugador (PJ oficial, TC%, partido por partido) y
    columnas TC/TC%/FPG en estadísticas (con el partido 32 cargado como en 15).
17. `equipo-stats.js` → temporada del equipo y box score del partido (EQUIPO=<slug>).
20. `planilla-sin-internet.js` → corta la señal a mitad del partido, comprueba la
    cola, que no deje finalizar, la subida al volver y la recuperación al reabrir
    (PARTIDO=<id sin datos>, SQL=<script que ejecuta SQL en pruebas>).
21. `recorrido.js` → recorre TODAS las páginas de una liga que no es LIBAVIME (LIGA=liga-nueva
    tras `supabase/pruebas/sembrar-liga-nueva.sql`) buscando enlaces fuera de la liga,
    textos de LIBAVIME, imágenes rotas, errores y desbordes en celular.
19. `pdfs.js` → descarga los 4 PDF de Estadísticas (Finales y Serie Regular) en SALIDA.
18. `faltas.js` → faltas por partido promediadas solo sobre partidos anotados (SLUG=<jugador>).

`clave.py <correo>` pone una contraseña temporal a un usuario de prueba y la imprime.
Ejemplo: `NODE_PATH=/tmp/e2e/node_modules CORREO=... CLAVE=$(python3 -I supabase/pruebas/navegador/clave.py ...) node supabase/pruebas/navegador/crear.js`
