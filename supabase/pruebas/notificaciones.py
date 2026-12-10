# Pruebas de la migración 025 (notificaciones de la app). SOLO para el
# proyecto de PRUEBAS.
# Uso: python3 -I supabase/pruebas/notificaciones.py
#
# Cubre: disparadores (resultado, inicio, actividad), sin repeticiones,
# recordatorios diarios, avisos manuales (solo admins, máx. 3/día, textos),
# privacidad de dispositivos y de la cola, y (si el sitio está en
# http://localhost:3931) la API de registro de dispositivos y de procesado.
#
# Crea una liga temporal (liga-temporal-avisos) y la borra al final.
# Cambia las contraseñas de admin_demo y consulta_planes.
import atexit, json, os, secrets, sys, urllib.request, urllib.error

def env(p):
    d = {}
    for l in open(p):
        l = l.strip()
        if l and not l.startswith('#') and '=' in l:
            k, v = l.split('=', 1); d[k] = v
    return d

E = env('.env.pruebas')
REF = 'nhqupfhsilhvrzvgjdoo'
if E.get('PRUEBAS_SUPABASE_REF') != REF or REF not in E.get('PRUEBAS_SUPABASE_URL', ''):
    sys.exit('DETENIDO: .env.pruebas no apunta al proyecto de PRUEBAS')
URL = E['PRUEBAS_SUPABASE_URL']; PUB = E['PRUEBAS_SUPABASE_ANON_KEY']; SEC = E['PRUEBAS_SUPABASE_SERVICE_ROLE_KEY']
TC = '00000000-0000-0000-0000-0000000d3e92'
SLUG = 'liga-temporal-avisos'
SITIO = 'http://localhost:3931'
S = {'Authorization': 'Bearer ' + SEC}

def req(method, path, body=None, token=None, key=PUB, extra=None, base=URL):
    h = {'apikey': key, 'Content-Type': 'application/json', 'Prefer': 'return=representation'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    r = urllib.request.Request(base + path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
    try:
        resp = urllib.request.urlopen(r, timeout=60); t = resp.read().decode()
        return resp.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def sql(q):
    b = json.dumps({'query': q, 'read_only': False}).encode()
    r = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query', data=b,
        headers={'Authorization': 'Bearer ' + E['SUPABASE_ACCESS_TOKEN'], 'Content-Type': 'application/json', 'User-Agent': 'quinteto-pruebas'})
    for intento in range(4):
        try:
            return json.load(urllib.request.urlopen(r, timeout=120))
        except urllib.error.HTTPError as e:
            if e.code in (502, 503, 504) and intento < 3: continue
            raise RuntimeError(e.read().decode()) from None

res = []
def check(desc, ok, detalle=''):
    res.append(bool(ok)); print(('✅' if ok else '❌'), desc, '' if ok else f'  → {str(detalle)[:300]}')

ids, tok = {}, {}
for nombre, correo in [('admin', 'admin_demo@pruebas.quinteto.invalid'), ('consulta', 'consulta_planes@pruebas.quinteto.invalid')]:
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crean aislamiento.py y planes.py)')
    ids[nombre] = fila[0]['id']; pw = secrets.token_urlsafe(18)
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra=S)
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
A, C = tok['admin'], tok['consulta']

def limpiar(momento):
    sql(f"""delete from public.dispositivos_app where token like 'prueba-avisos-%';
            delete from public.estadisticas_partido where partido_id in (select id from public.partidos where liga_id = '{TC}');
            delete from public.partidos where liga_id = '{TC}';
            delete from public.jugadores where liga_id = '{TC}';
            delete from public.admin_temporadas where liga_id = '{TC}';
            delete from public.ligas where id = '{TC}' and slug = '{SLUG}';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)
sql(f"""insert into public.ligas (id, slug, nombre, nombre_corto, estado) values ('{TC}', '{SLUG}', 'Liga Temporal Avisos', 'AVISOS', 'activa');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TC}', '{ids['admin']}', 'Administrador');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TC}', '{ids['consulta']}', 'Consulta');""")
temporada = sql(f"insert into public.admin_temporadas (nombre, activa, liga_id) values ('Temporada avisos', true, '{TC}') returning id")[0]['id']
jugador = sql(f"insert into public.jugadores (nombre, slug, equipo, liga_id) values ('Jugador Avisos', 'jugador-avisos', 'Rojos', '{TC}') returning id")[0]['id']
jugador2 = sql(f"insert into public.jugadores (nombre, slug, equipo, liga_id) values ('Jugador Avisos Dos', 'jugador-avisos-dos', 'Azules', '{TC}') returning id")[0]['id']

def avisos(tipo=None):
    f = f" and tipo = '{tipo}'" if tipo else ''
    return sql(f"select tipo, clave, titulo, cuerpo, ruta, estado from public.avisos_app where liga_id = '{TC}'{f} order by id")

def partido(fecha_sql, estado='Programado'):
    return sql(f"""insert into public.partidos (equipo_local, equipo_visitante, fecha, hora, cancha, estado, temporada_id, liga_id)
                   values ('Rojos', 'Azules', to_char({fecha_sql}, 'YYYY-MM-DD'), '4:00 PM', 'Club Prueba', '{estado}', {temporada}, '{TC}')
                   returning id""")[0]['id']

# --- 1. Empieza el partido ---------------------------------------------
hoy = partido('public.hoy_rd()')
sql(f"insert into public.estadisticas_partido (partido_id, jugador_id, puntos, liga_id) values ({hoy}, {jugador}, 2, '{TC}')")
a = avisos('inicio')
check('Primera estadística de un partido de hoy → aviso "Empieza"', len(a) == 1 and a[0]['titulo'] == 'Empieza: Rojos vs Azules', a)
check('…con la cancha en el texto', a and 'Club Prueba' in a[0]['cuerpo'], a)
sql(f"insert into public.estadisticas_partido (partido_id, jugador_id, puntos, liga_id) values ({hoy}, {jugador2}, 3, '{TC}')")
check('Más estadísticas del mismo partido no repiten el aviso', len(avisos('inicio')) == 1, avisos('inicio'))
viejo = partido("public.hoy_rd() - 5")
sql(f"insert into public.estadisticas_partido (partido_id, jugador_id, puntos, liga_id) values ({viejo}, {jugador}, 2, '{TC}')")
check('Corregir la planilla de un partido de otro día no avisa', len(avisos('inicio')) == 1, avisos('inicio'))

# --- 2. Resultado final ------------------------------------------------
sql(f"update public.partidos set puntos_local = 78, puntos_visitante = 71, estado = 'Finalizado' where id = {hoy}")
a = avisos('resultado')
check('Partido Finalizado → aviso "Final"', len(a) == 1 and a[0]['titulo'] == 'Final: Rojos 78 – 71 Azules', a)
check('…que abre el resultado del partido', a and a[0]['ruta'] == f'/resultados/{hoy}', a)
sql(f"update public.partidos set estado = 'Programado' where id = {hoy}; update public.partidos set estado = 'Finalizado' where id = {hoy}")
check('Volver a finalizar el mismo partido no repite el aviso', len(avisos('resultado')) == 1, avisos('resultado'))

# --- 3. Actividades ----------------------------------------------------
sql(f"""insert into public.actividades_liga (liga_id, tipo, titulo, fecha_inicio, lugar, publica)
        values ('{TC}', 'aniversario', 'Aniversario avisos', public.hoy_rd() + 1, 'Club Prueba', true),
               ('{TC}', 'otro', 'Reunión interna', public.hoy_rd() + 1, null, false),
               ('{TC}', 'otro', 'Actividad pasada', public.hoy_rd() - 3, null, true)""")
a = avisos('actividad_nueva')
check('Actividad pública futura → aviso; privada o pasada → no', len(a) == 1 and a[0]['titulo'] == 'Nueva actividad: Aniversario avisos', a)

# --- 4. Recordatorios --------------------------------------------------
partido('public.hoy_rd()')
n = sql("select public.encolar_recordatorios_app() as n")[0]['n']
rp, ra = avisos('recordatorio_partido'), avisos('recordatorio_actividad')
check('Recordatorio de los partidos de hoy no finalizados', len(rp) == 1 and rp[0]['titulo'].startswith('Hoy 4:00 PM: Rojos vs Azules'), rp)
check('Recordatorio de la actividad pública de mañana (no la privada)', len(ra) == 1 and ra[0]['titulo'] == 'Mañana: Aniversario avisos', ra)
check('encolar_recordatorios_app devuelve cuántos encoló', n >= 2, n)
sql("select public.encolar_recordatorios_app()")
check('Llamarla dos veces el mismo día no duplica', len(avisos('recordatorio_partido')) == 1 and len(avisos('recordatorio_actividad')) == 1)

# --- 5. Avisos manuales ------------------------------------------------
def manual(token, titulo='Aviso', cuerpo='Se suspende la jornada por lluvia'):
    return req('POST', '/rest/v1/rpc/enviar_aviso_manual', {'p_liga': TC, 'p_titulo': titulo, 'p_cuerpo': cuerpo}, token)
s, r = manual(C)
check('Un miembro de Consulta NO envía avisos', s >= 400 and 'SOLO_ADMINISTRADORES' in str(r), (s, r))
s, r = manual(A, titulo='', cuerpo='x')
check('Título vacío se rechaza', s >= 400 and 'AVISO_TEXTO' in str(r), (s, r))
s, r = manual(A, cuerpo='x' * 241)
check('Mensaje de más de 240 se rechaza', s >= 400 and 'AVISO_TEXTO' in str(r), (s, r))
oks = [manual(A, titulo=f'Aviso {i}')[0] for i in range(3)]
check('El administrador envía 3 avisos en el día', oks == [200, 200, 200], oks)
s, r = manual(A, titulo='Aviso 4')
check('El cuarto aviso del día se rechaza', s >= 400 and 'AVISO_LIMITE' in str(r), (s, r))
sql(f"update public.suscripciones set vence_el = public.hoy_rd() - 20 where liga_id = '{TC}'")
sql(f"delete from public.avisos_app where liga_id = '{TC}' and tipo = 'manual'")
s, r = manual(A)
check('Liga vencida (solo lectura) no envía avisos', s >= 400 and 'SOLO_LECTURA' in str(r), (s, r))
sql(f"update public.suscripciones set vence_el = public.hoy_rd() + 30 where liga_id = '{TC}'")

# --- 6. Privacidad -----------------------------------------------------
sql(f"insert into public.dispositivos_app (token, plataforma, ligas) values ('prueba-avisos-{secrets.token_hex(12)}', 'android', array['{TC}'::uuid])")
s, r = req('GET', '/rest/v1/dispositivos_app?select=token')
check('Un visitante NO lee los dispositivos', s >= 400 or r == [], (s, r))
s, r = req('GET', '/rest/v1/dispositivos_app?select=token', token=A)
check('Un administrador tampoco lee los dispositivos', s >= 400 or r == [], (s, r))
s, r = req('GET', f'/rest/v1/avisos_app?select=id&liga_id=eq.{TC}', token=A)
check('El administrador ve el historial de avisos de su liga', s == 200 and len(r) >= 5, (s, r))
s, r = req('GET', f'/rest/v1/avisos_app?select=id&liga_id=eq.{TC}', token=C)
check('Un miembro de Consulta NO ve el historial', s == 200 and r == [], (s, r))
s, r = req('GET', f'/rest/v1/avisos_app?select=id&liga_id=eq.{TC}')
check('Un visitante NO ve el historial', s >= 400 or r == [], (s, r))
s, r = req('POST', '/rest/v1/avisos_app', {'liga_id': TC, 'tipo': 'manual', 'clave': 'x', 'titulo': 'x', 'cuerpo': 'x'}, A)
check('Nadie escribe directamente en la cola', s >= 400, (s, r))

# --- 7. API del sitio (opcional) ----------------------------------------
def sitio_arriba():
    try: urllib.request.urlopen(SITIO + '/login', timeout=5); return True
    except Exception: return False

if sitio_arriba():
    token = 'prueba-avisos-' + secrets.token_hex(16)
    s, r = req('POST', '/api/app/dispositivo', {'token': token, 'plataforma': 'ios', 'ligas': [SLUG, 'no-existe-xyz']}, base=SITIO)
    fila = sql(f"select plataforma, ligas, activo from public.dispositivos_app where token = '{token}'")
    check('La app registra su teléfono sin sesión (solo ligas activas)', s in (200, 201) and fila and fila[0]['ligas'] == [TC], (s, r, fila))
    s, r = req('POST', '/api/app/dispositivo', {'token': 'corto', 'plataforma': 'ios', 'ligas': []}, base=SITIO)
    check('Token inválido se rechaza', s == 400, (s, r))
    s, r = req('DELETE', '/api/app/dispositivo', {'token': token}, base=SITIO)
    fila = sql(f"select activo from public.dispositivos_app where token = '{token}'")
    check('La app puede darse de baja', s in (200, 204) and fila and fila[0]['activo'] is False, (s, r, fila))
    s, r = req('POST', '/api/app/procesar', {}, base=SITIO)
    check('Procesar la cola exige la clave del servidor', s in (401, 503), (s, r))
else:
    print('⚠️  API NO probada: el sitio no está en', SITIO)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if all(res) else 1)
