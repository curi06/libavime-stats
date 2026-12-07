# Pruebas de la migración 015 (entrenadores, Fase E). SOLO para el proyecto
# de PRUEBAS.
# Uso: python3 -I supabase/pruebas/entrenadores.py
#
# Cubre: P17 (solo Liga Pro), P18 (otro equipo), P26 (foto, número y
# posición sí; lo demás no), fotos por carpeta de equipo, bajada de plan,
# solo lectura y que el administrador no cambia.
#
# Crea una liga temporal (liga-temporal-entrenadores) y, si falta, la cuenta
# entrenador_pruebas@pruebas.quinteto.invalid. Cambia las contraseñas de
# admin_demo y de esa cuenta. Borra todo al final salvo la auditoría.
import atexit, json, os, secrets, sys, urllib.parse, urllib.request, urllib.error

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
TE = '00000000-0000-0000-0000-0000000d3e96'
SLUG = 'liga-temporal-entrenadores'
CORREO_ENT = 'entrenador_pruebas@pruebas.quinteto.invalid'
S = {'Authorization': 'Bearer ' + SEC}

def req(method, path, body=None, token=None, key=PUB, extra=None, raw=None, tipo='application/json'):
    h = {'apikey': key, 'Content-Type': tipo, 'Prefer': 'return=representation'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request(URL + path, data=data, headers=h, method=method)
    try:
        resp = urllib.request.urlopen(r, timeout=60); t = resp.read().decode()
        return resp.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()

def sql(q):
    b = json.dumps({'query': q, 'read_only': False}).encode()
    r = urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query', data=b,
        headers={'Authorization': 'Bearer ' + E['SUPABASE_ACCESS_TOKEN'], 'Content-Type': 'application/json', 'User-Agent': 'quinteto-pruebas'})
    try:
        return json.load(urllib.request.urlopen(r, timeout=120))
    except urllib.error.HTTPError as e:
        raise RuntimeError(e.read().decode()) from None

def sql_error(q):
    try:
        sql(q); return ''
    except RuntimeError as e:
        return str(e)

res = []
def check(desc, ok, detalle=''):
    res.append(bool(ok)); print(('✅' if ok else '❌'), desc, '' if ok else f'  → {str(detalle)[:300]}')

def rpc(nombre, args, token=None):
    return req('POST', f'/rest/v1/rpc/{nombre}', args, token)

# --- Cuentas ----------------------------------------------------------
ids, tok = {}, {}
def entrar(nombre, correo):
    pw = secrets.token_urlsafe(18)
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if fila:
        ids[nombre] = fila[0]['id']
        req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra=S)
    else:
        s, r = req('POST', '/auth/v1/admin/users', {'email': correo, 'password': pw, 'email_confirm': True}, key=SEC, extra=S)
        ids[nombre] = r['id']
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
if not sql("select 1 from auth.users where email = 'admin_demo@pruebas.quinteto.invalid'"):
    sys.exit('DETENIDO: falta admin_demo (la crea aislamiento.py)')
entrar('admin', 'admin_demo@pruebas.quinteto.invalid')
entrar('ent', CORREO_ENT)
A, T = tok['admin'], tok['ent']

def borrar_fotos():
    for carpeta in [TE, f'{TE}/equipos']:
        s, r = req('POST', '/storage/v1/object/list/Jugadores', {'prefix': carpeta, 'limit': 100}, key=SEC, extra=S)
        if s == 200 and isinstance(r, list):
            for o in r:
                if o.get('id') is None:  # subcarpeta
                    s2, r2 = req('POST', '/storage/v1/object/list/Jugadores', {'prefix': f"{carpeta}/{o['name']}", 'limit': 100}, key=SEC, extra=S)
                    rutas = [f"{carpeta}/{o['name']}/{x['name']}" for x in (r2 if isinstance(r2, list) else []) if x.get('id')]
                else:
                    rutas = [f"{carpeta}/{o['name']}"]
                if rutas:
                    req('DELETE', '/storage/v1/object/Jugadores', {'prefixes': rutas}, key=SEC, extra=S)

def limpiar(momento):
    borrar_fotos()
    sql(f"""update public.suscripciones set plan_codigo = 'free_trial', ciclo = 'prueba', vence_el = public.hoy_rd() + 30, cancelada_en = null where liga_id = '{TE}';
            delete from public.miembros_liga where liga_id = '{TE}' and rol = 'Entrenador';
            delete from public.jugadores where liga_id = '{TE}';
            delete from public.equipos where liga_id = '{TE}';
            delete from public.ligas where id = '{TE}' and slug = '{SLUG}';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)
sql(f"""insert into public.ligas (id, slug, nombre, estado) values ('{TE}', '{SLUG}', 'Liga Temporal Entrenadores', 'activa');
        update public.suscripciones set plan_codigo = 'liga', ciclo = 'mensual', vence_el = public.hoy_rd() + 30 where liga_id = '{TE}';
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TE}', '{ids['admin']}', 'Administrador');
        insert into public.equipos (nombre, slug, liga_id) values ('Equipo A', 'equipo-a', '{TE}'), ('Equipo B', 'equipo-b', '{TE}');
        insert into public.jugadores (nombre, slug, equipo, liga_id, numero, posicion)
          values ('Jugador A', 'jugador-a', 'Equipo A', '{TE}', 4, 'Base'), ('Jugador B', 'jugador-b', 'Equipo B', '{TE}', 7, 'Alero');""")
EQ = {x['slug']: x['id'] for x in sql(f"select id, slug from public.equipos where liga_id = '{TE}'")}
JA = sql(f"select id from public.jugadores where liga_id = '{TE}' and slug = 'jugador-a'")[0]['id']
JB = sql(f"select id from public.jugadores where liga_id = '{TE}' and slug = 'jugador-b'")[0]['id']
def plan(codigo, vence='public.hoy_rd() + 30'):
    sql(f"update public.suscripciones set plan_codigo = '{codigo}', ciclo = 'mensual', vence_el = {vence} where liga_id = '{TE}'")
def alta_entrenador(extra_cols='', extra_vals=''):
    return sql_error(f"insert into public.miembros_liga (liga_id, usuario_id, rol, equipo_id{extra_cols}) values ('{TE}', '{ids['ent']}', 'Entrenador', {EQ['equipo-a']}{extra_vals})")

# --- 1. Alta (P17) ----------------------------------------------------
e = alta_entrenador()
check('Plan Liga: invitar un entrenador se rechaza (P17)', 'LIMITE_PLAN:entrenadores:0' in e, e)
plan('liga_pro')
e = sql_error(f"insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TE}', '{ids['ent']}', 'Entrenador')")
check('Un entrenador sin equipo no se permite', 'miembros_liga_entrenador_check' in e, e)
e = alta_entrenador(', puede_planilla', ', true')
check('Un entrenador no puede tener planilla', 'miembros_liga_entrenador_check' in e, e)
otro = sql("select id from public.equipos where liga_id <> '00000000-0000-0000-0000-0000000d3e96' limit 1")
e = sql_error(f"insert into public.miembros_liga (liga_id, usuario_id, rol, equipo_id) values ('{TE}', '{ids['ent']}', 'Entrenador', {otro[0]['id']})") if otro else 'ENTRENADOR_EQUIPO_NO_VALIDO'
check('El equipo del entrenador debe ser de la misma liga', 'ENTRENADOR_EQUIPO_NO_VALIDO' in e, e)
e = alta_entrenador()
check('Liga Pro: el entrenador entra (P17)', e == '', e)
s, r = rpc('mi_rol_en_liga', {'p_liga': TE}, T)
check('Su rol en el panel es "Entrenador"', s == 200 and r == 'Entrenador', r)
s, r = rpc('equipo_de_entrenador', {'p_liga': TE}, T)
check('…ligado a su equipo', s == 200 and r == EQ['equipo-a'], r)
s, r = rpc('puede_planilla_liga', {'p_liga': TE}, T)
check('El entrenador NO puede anotar planillas', s == 200 and r is False, r)
s, r = rpc('resumen_plan', {'p_liga': TE}, A)
check('El consumo cuenta 1 entrenador', s == 200 and r['consumo']['entrenadores'] == 1, r)

# --- 2. Jugadores (P26, P18) ------------------------------------------
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'numero': 23, 'posicion': 'Escolta', 'foto': 'https://ejemplo.invalid/a.png'}, T)
check('Cambia foto, número y posición de un jugador de su equipo (P26)', s == 200 and len(r) == 1 and r[0]['numero'] == 23, r)
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'nombre': 'Otro nombre'}, T)
check('Cambiar el nombre se rechaza (P26)', s >= 400 and 'ENTRENADOR_SOLO_FOTO_NUMERO_POSICION' in str(r), r)
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'activo': False}, T)
check('Desactivar un jugador se rechaza', s >= 400, r)
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'equipo': 'Equipo B'}, T)
check('Pasar un jugador a otro equipo se rechaza', s >= 400, r)
s, r = req('POST', '/rest/v1/jugadores', {'nombre': 'Nuevo', 'slug': 'nuevo', 'equipo': 'Equipo A', 'liga_id': TE}, T)
check('Crear un jugador se rechaza (P26)', s >= 400, r)
s, r = req('DELETE', f'/rest/v1/jugadores?id=eq.{JA}', None, T)
quedan = sql(f"select count(*) as n from public.jugadores where id = {JA}")[0]['n']
check('Borrar un jugador no tiene efecto (P26)', quedan == 1, r)
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JB}', {'numero': 99}, T)
check('Editar un jugador de otro equipo no tiene efecto (P18)', s == 200 and r == [] and sql(f"select numero from public.jugadores where id = {JB}")[0]['numero'] == 7, r)
s, r = req('PATCH', f'/rest/v1/equipos?id=eq.{EQ["equipo-a"]}', {'color': '#000000'}, T)
check('El entrenador no edita su equipo (solo jugadores)', s == 200 and r == [], r)

# --- 3. Fotos por carpeta de equipo -----------------------------------
def subir(bucket, ruta, token):
    return req('POST', f'/storage/v1/object/{bucket}/{ruta}', raw=b'\x89PNG prueba', token=token, tipo='image/png', extra={'x-upsert': 'true'})[0]
check('Sube una foto a la carpeta de su equipo', subir('Jugadores', f"{TE}/equipos/{EQ['equipo-a']}/foto.png", T) == 200)
check('No sube a la carpeta de otro equipo', subir('Jugadores', f"{TE}/equipos/{EQ['equipo-b']}/foto.png", T) >= 400)
check('No sube a la carpeta general de la liga', subir('Jugadores', f'{TE}/foto.png', T) >= 400)
check('No sube logos de equipos', subir('Equipos', f'{TE}/logo.png', T) >= 400)

# --- 4. Solo lectura y bajada de plan ---------------------------------
plan('liga_pro', 'public.hoy_rd() - 20')
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'numero': 5}, T)
check('Liga en solo lectura: el entrenador tampoco escribe', s >= 400 and 'SOLO_LECTURA' in str(r), r)
check('Liga en solo lectura: no sube fotos', subir('Jugadores', f"{TE}/equipos/{EQ['equipo-a']}/foto2.png", T) >= 400)
plan('liga')
s, r = rpc('mi_rol_en_liga', {'p_liga': TE}, T)
check('Al bajar de Liga Pro el entrenador queda como Consulta', s == 200 and r == 'Consulta', r)
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'numero': 6}, T)
check('…y ya no edita jugadores', s == 200 and r == [], r)
check('…ni sube fotos', subir('Jugadores', f"{TE}/equipos/{EQ['equipo-a']}/foto3.png", T) >= 400)
quedo = sql(f"select count(*) as n from public.miembros_liga where liga_id = '{TE}' and rol = 'Entrenador'")[0]['n']
check('…pero su membresía se conserva', quedo == 1)
plan('liga_pro')
s, r = rpc('mi_rol_en_liga', {'p_liga': TE}, T)
check('Al volver a Liga Pro recupera el rol', s == 200 and r == 'Entrenador', r)

# --- 5. El administrador no cambia ------------------------------------
s, r = req('PATCH', f'/rest/v1/jugadores?id=eq.{JA}', {'nombre': 'Jugador A2', 'equipo': 'Equipo B'}, A)
check('El administrador sigue cambiando cualquier dato', s == 200 and len(r) == 1, r)
check('El administrador sigue subiendo a la carpeta general', subir('Jugadores', f'{TE}/admin.png', A) == 200)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
