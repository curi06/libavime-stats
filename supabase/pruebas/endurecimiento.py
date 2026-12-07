# Pruebas de la migración 011 (endurecimiento, fase A). SOLO para el proyecto
# de PRUEBAS: lee .env.pruebas y se niega a correr contra otro proyecto.
# Uso: python3 -I supabase/pruebas/endurecimiento.py
#
# Cubre: miembros solo por API, anotador limitado a marcador y estado (P25),
# temporada activa única con activar_temporada (P9, P30), límites de buckets
# y que un administrador de LIBAVIME sigue escribiendo (parte de P31; la vía
# heredada admin_usuarios la cubre compatibilidad.py).
#
# Crea en liga-demo dos temporadas y un partido con nombres propios de esta
# suite, y los borra al final (también si falla). Cambia las contraseñas de
# las cuentas de prueba admin_lib, admin_demo y planilla_demo.
import atexit, json, os, secrets, sys, urllib.request, urllib.error

def env(p):
    d = {}
    for l in open(p):
        l = l.strip()
        if l and not l.startswith('#') and '=' in l:
            k, v = l.split('=', 1); d[k] = v
    return d

E = env('.env.pruebas')
REF_PRUEBAS = 'nhqupfhsilhvrzvgjdoo'
if E.get('PRUEBAS_SUPABASE_REF') != REF_PRUEBAS or REF_PRUEBAS not in E.get('PRUEBAS_SUPABASE_URL', ''):
    sys.exit('DETENIDO: .env.pruebas no apunta al proyecto de PRUEBAS')
URL = E['PRUEBAS_SUPABASE_URL']; PUB = E['PRUEBAS_SUPABASE_ANON_KEY']; SEC = E['PRUEBAS_SUPABASE_SERVICE_ROLE_KEY']
LIB = '00000000-0000-0000-0000-00000000a001'
DEMO = '00000000-0000-0000-0000-0000000d3e01'
TEMP_A, TEMP_B = 'Endurecimiento A', 'Endurecimiento B'
LOCAL, VISITA, FECHA = 'Local Endurecimiento', 'Visita Endurecimiento', '2026-12-06'

def req(method, path, body=None, token=None, key=PUB, extra=None, raw=None, tipo='application/json'):
    h = {'apikey': key, 'Content-Type': tipo, 'Prefer': 'return=representation'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    datos = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(URL + path, data=datos, headers=h, method=method)
    try:
        resp = urllib.request.urlopen(r, timeout=60); t = resp.read().decode()
        return resp.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def sql(q):
    b = json.dumps({'query': q, 'read_only': False}).encode()
    r = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF_PRUEBAS}/database/query", data=b,
        headers={'Authorization': 'Bearer ' + E['SUPABASE_ACCESS_TOKEN'], 'Content-Type': 'application/json',
                 'User-Agent': 'quinteto-pruebas'})
    return json.load(urllib.request.urlopen(r, timeout=120))

res = []
def check(desc, ok):
    res.append(bool(ok)); print(('✅' if ok else '❌'), desc)

# --- Comprobaciones previas -------------------------------------------
estado_demo = sql(f"select estado from public.ligas where id = '{DEMO}' and slug = 'liga-demo'")
if not estado_demo or estado_demo[0]['estado'] != 'activa':
    sys.exit('DETENIDO: liga-demo no existe o no está activa (corre antes aislamiento.py)')

# --- Cuentas de prueba (contraseña nueva en cada ejecución) -----------
ids, tok = {}, {}
for nombre in ['admin_lib', 'admin_demo', 'planilla_demo']:
    correo = f'{nombre}@pruebas.quinteto.invalid'; pw = secrets.token_urlsafe(18)
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila:
        sys.exit(f'DETENIDO: falta la cuenta {correo} (la crea aislamiento.py)')
    ids[nombre] = fila[0]['id']
    s, _ = req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
    if s >= 300: sys.exit(f'DETENIDO: no se pudo preparar {correo}')
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw})
    tok[nombre] = r['access_token']

roles = {f['usuario_id']: f['rol'] for f in sql(
    f"select usuario_id, rol from public.miembros_liga where liga_id = '{DEMO}' and activo")}
if roles.get(ids['admin_demo']) != 'Administrador' or roles.get(ids['planilla_demo']) != 'Planilla':
    sys.exit('DETENIDO: los roles de liga-demo no son los esperados (corre antes aislamiento.py)')

# --- Fixtures y limpieza ----------------------------------------------
SUBIDAS = []
def limpiar(momento):
    sql(f"""delete from public.partidos where liga_id = '{DEMO}' and equipo_local = '{LOCAL}'
              and equipo_visitante = '{VISITA}' and fecha = '{FECHA}';
            delete from public.admin_temporadas where liga_id = '{DEMO}' and nombre in ('{TEMP_A}', '{TEMP_B}');""")
    for ruta in SUBIDAS:
        req('DELETE', '/storage/v1/object/Jugadores', {'prefixes': [ruta]}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
    quedan = sql(f"""select (select count(*) from public.admin_temporadas where liga_id = '{DEMO}' and nombre in ('{TEMP_A}', '{TEMP_B}'))
                      + (select count(*) from public.partidos where liga_id = '{DEMO}' and equipo_local = '{LOCAL}') as n""")[0]['n']
    print(f'— Limpieza ({momento}): {"hecha" if quedan == 0 else f"QUEDAN {quedan} filas"}')
    return quedan == 0

def _final():
    try:
        if not limpiar('final'): os._exit(1)
        # Si liga-demo tenía otra temporada activa, se restaura.
        if demo_activa:
            sql(f'update public.admin_temporadas set activa = true where id = {demo_activa[0]}')
    except Exception as e:
        print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

activas_antes = sql("select liga_id::text, id from public.admin_temporadas where activa order by liga_id")
lib_activa = [f['id'] for f in activas_antes if f['liga_id'] == LIB]
demo_activa = [f['id'] for f in activas_antes if f['liga_id'] == DEMO]
limpiar('inicio')
atexit.register(_final)

filas = sql(f"""insert into public.admin_temporadas (nombre, liga_id, activa)
                values ('{TEMP_A}', '{DEMO}', false), ('{TEMP_B}', '{DEMO}', false)
                returning id, nombre""")
ta = next(f['id'] for f in filas if f['nombre'] == TEMP_A)
tb = next(f['id'] for f in filas if f['nombre'] == TEMP_B)
pid = sql(f"""insert into public.partidos (equipo_local, equipo_visitante, fecha, hora, estado, temporada_id, liga_id)
              values ('{LOCAL}', '{VISITA}', '{FECHA}', '6:00 PM', 'Programado', {ta}, '{DEMO}') returning id""")[0]['id']

# --- 1. Miembros solo por API -----------------------------------------
s, r = req('POST', '/rest/v1/miembros_liga', {'liga_id': DEMO, 'usuario_id': ids['admin_lib'], 'rol': 'Consulta'}, tok['admin_demo'])
check('Admin demo NO puede añadir miembros desde el navegador', s in (401, 403))
s, r = req('PATCH', f"/rest/v1/miembros_liga?liga_id=eq.{DEMO}&usuario_id=eq.{ids['planilla_demo']}", {'rol': 'Administrador'}, tok['admin_demo'])
sigue = sql(f"select rol from public.miembros_liga where liga_id = '{DEMO}' and usuario_id = '{ids['planilla_demo']}'")
check('Admin demo NO puede cambiar roles desde el navegador', s == 200 and r == [] and sigue and sigue[0]['rol'] == 'Planilla')
s, r = req('DELETE', f"/rest/v1/miembros_liga?liga_id=eq.{DEMO}&usuario_id=eq.{ids['planilla_demo']}", None, tok['admin_demo'])
sigue = sql(f"select count(*) as n from public.miembros_liga where liga_id = '{DEMO}' and usuario_id = '{ids['planilla_demo']}'")
check('Admin demo NO puede quitar miembros desde el navegador', s == 200 and r == [] and sigue[0]['n'] == 1)
s, r = req('GET', f"/rest/v1/miembros_liga?select=usuario_id&usuario_id=eq.{ids['planilla_demo']}", None, tok['planilla_demo'])
check('Cada miembro sigue viendo su propia membresía', s == 200 and len(r) >= 1)

# --- 2. Anotador limitado (P25) ---------------------------------------
s, r = req('PATCH', f'/rest/v1/partidos?id=eq.{pid}', {'puntos_local': 5, 'puntos_visitante': 3}, tok['planilla_demo'])
check('Anotador cambia el marcador', s == 200 and len(r) == 1 and r[0]['puntos_local'] == 5)
s, r = req('PATCH', f'/rest/v1/partidos?id=eq.{pid}', {'estado': 'Finalizado'}, tok['planilla_demo'])
check('Anotador cambia el estado del partido', s == 200 and len(r) == 1 and r[0]['estado'] == 'Finalizado')
for campo, valor in [('fecha', '2026-12-31'), ('hora', '9:00 PM'), ('equipo_local', 'Otro'), ('cancha', 'Otra')]:
    s, r = req('PATCH', f'/rest/v1/partidos?id=eq.{pid}', {campo: valor}, tok['planilla_demo'])
    check(f'Anotador NO puede cambiar {campo}', s >= 400 and 'ANOTADOR_SOLO_MARCADOR' in str(r))
s, r = req('PATCH', f'/rest/v1/partidos?id=eq.{pid}', {'puntos_local': 7, 'fecha': '2026-12-31'}, tok['planilla_demo'])
fila = sql(f'select puntos_local, fecha from public.partidos where id = {pid}')[0]
check('Anotador NO cuela un cambio de fecha junto al marcador (nada se guarda)', s >= 400 and fila['puntos_local'] == 5 and fila['fecha'] == FECHA)
s, r = req('PATCH', f'/rest/v1/partidos?id=eq.{pid}', {'hora': '7:00 PM', 'cancha': 'Club Demo'}, tok['admin_demo'])
check('Administrador sí cambia hora y cancha', s == 200 and len(r) == 1 and r[0]['hora'] == '7:00 PM')

# --- 3. Temporada activa única (P9, P30) ------------------------------
s, r = req('POST', '/rest/v1/rpc/activar_temporada', {'p_temporada': ta}, tok['admin_demo'])
check('Admin demo activa la temporada A con activar_temporada', s in (200, 204))
s, r = req('POST', '/rest/v1/rpc/activar_temporada', {'p_temporada': tb}, tok['admin_demo'])
estado = {f['id']: f['activa'] for f in sql(f'select id, activa from public.admin_temporadas where id in ({ta}, {tb})')}
check('Activar B desactiva A en la misma operación (P9)', s in (200, 204) and estado == {ta: False, tb: True})
s, r = req('PATCH', f'/rest/v1/admin_temporadas?id=eq.{ta}', {'activa': True}, tok['admin_demo'])
check('Un UPDATE directo que deje dos activas se rechaza (índice único)', s == 409 or '23505' in str(r))
s, r = req('POST', '/rest/v1/rpc/activar_temporada', {'p_temporada': ta}, tok['planilla_demo'])
check('Anotador NO puede activar temporadas', s >= 400)
s, r = req('POST', '/rest/v1/rpc/activar_temporada', {'p_temporada': ta})
check('Visitante NO puede activar temporadas', s >= 400)
if lib_activa:
    s, r = req('POST', '/rest/v1/rpc/activar_temporada', {'p_temporada': lib_activa[0]}, tok['admin_demo'])
    check('Admin demo NO puede activar temporadas de LIBAVIME', s >= 400)
lib_despues = [f['id'] for f in sql(f"select id from public.admin_temporadas where liga_id = '{LIB}' and activa")]
check('La temporada activa de LIBAVIME no cambió (P30)', lib_despues == lib_activa)
dos = sql('select count(*) as n from (select liga_id from public.admin_temporadas where activa group by liga_id having count(*) > 1) x')[0]['n']
check('Ninguna liga tiene dos temporadas activas', dos == 0)

# --- 4. Límites de los buckets ----------------------------------------
def subir(ruta, datos, tipo):
    s, _ = req('POST', f'/storage/v1/object/Jugadores/{ruta}', token=tok['admin_demo'], raw=datos, tipo=tipo, extra={'x-upsert': 'true'})
    return s
png = b'\x89PNG\r\n\x1a\n' + b'0' * 100
ruta_ok = f'{DEMO}/endurecimiento-ok.png'; SUBIDAS.append(ruta_ok)
check('Admin demo sube un PNG pequeño', subir(ruta_ok, png, 'image/png') == 200)
ruta_svg = f'{DEMO}/endurecimiento.svg'; SUBIDAS.append(ruta_svg)
check('NO se admite SVG', subir(ruta_svg, b'<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml') >= 400)
ruta_grande = f'{DEMO}/endurecimiento-grande.png'; SUBIDAS.append(ruta_grande)
check('NO se admite una imagen de más de 5 MB', subir(ruta_grande, png + b'0' * (5 * 1024 * 1024 + 10), 'image/png') >= 400)

# --- 5. LIBAVIME sigue escribiendo (P31, vía miembros_liga) -----------
lib_partido = sql(f"select id, hora from public.partidos where liga_id = '{LIB}' order by id limit 1")
if lib_partido:
    p = lib_partido[0]
    s, r = req('PATCH', f"/rest/v1/partidos?id=eq.{p['id']}", {'hora': p['hora']}, tok['admin_lib'])
    check('Admin de LIBAVIME (miembros_liga) sigue editando sus partidos', s == 200 and len(r) == 1)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
