# Pruebas de la migración 013 (motor de límites, Fase C). SOLO para el
# proyecto de PRUEBAS.
# Uso: python3 -I supabase/pruebas/limites.py
#
# Cubre en la base: P1-P7, P8 (base), P10, P13, P14, P20, P21, P22 (base),
# P24, P28 y que las funciones del plan se pueden consultar.
#
# Crea una liga temporal (liga-temporal-limites) con admin_demo de
# administrador y la borra al final. Pone temporalmente a 0 MB el
# almacenamiento de Free Trial y lo restaura. Cambia las contraseñas de
# admin_demo, admin_lib y plataforma.
import atexit, json, os, secrets, sys, threading, urllib.parse, urllib.request, urllib.error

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
LIB = '00000000-0000-0000-0000-00000000a001'
TL = '00000000-0000-0000-0000-0000000d3e98'
SLUG = 'liga-temporal-limites'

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

def rpc(nombre, args, token=None, key=PUB):
    return req('POST', f'/rest/v1/rpc/{nombre}', args, token, key=key)

# --- Cuentas ----------------------------------------------------------
ids, tok = {}, {}
for nombre in ['admin_demo', 'admin_lib', 'plataforma']:
    correo = f'{nombre}@pruebas.quinteto.invalid'; pw = secrets.token_urlsafe(18)
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crea aislamiento.py)')
    ids[nombre] = fila[0]['id']
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
otro = sql("select id from auth.users where email = 'consulta_planes@pruebas.quinteto.invalid'")
if not otro: sys.exit('DETENIDO: falta consulta_planes (la crea planes.py)')
ids['otro'] = otro[0]['id']

almacen_ft = sql("select max_almacenamiento_mb as m from public.planes where codigo = 'free_trial'")[0]['m']

def borrar_archivos():
    s, r = req('POST', '/storage/v1/object/list/Equipos', {'prefix': TL, 'limit': 100}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
    rutas = [f"{TL}/{o['name']}" for o in r] if s == 200 and isinstance(r, list) else []
    if rutas:
        req('DELETE', '/storage/v1/object/Equipos', {'prefixes': rutas}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})

def limpiar(momento):
    sql(f"update public.planes set max_almacenamiento_mb = {almacen_ft} where codigo = 'free_trial';"
        f"update public.suscripciones set ciclo = 'prueba', vence_el = public.hoy_rd() + 30, cancelada_en = null, plan_codigo = 'free_trial' where liga_id = '{TL}';")
    borrar_archivos()
    sql(f"delete from public.jugadores where liga_id = '{TL}';"
        f"delete from public.equipos where liga_id = '{TL}';"
        f"delete from public.ligas where id = '{TL}' and slug = '{SLUG}';")
    # La auditoría es inmutable (014): sus filas se quedan.
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)

sql(f"""insert into public.ligas (id, slug, nombre, estado) values ('{TL}', '{SLUG}', 'Liga Temporal Límites', 'activa');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TL}', '{ids['admin_demo']}', 'Administrador');""")
A = tok['admin_demo']

def equipo(n): return {'nombre': f'Límite {n}', 'slug': f'limite-{n}', 'liga_id': TL}
def contar(tabla): return sql(f"select count(*) as n from public.{tabla} where liga_id = '{TL}' and activo")[0]['n']
def suscripcion(plan='free_trial', ciclo='prueba', vence='public.hoy_rd() + 30', cancelada=False):
    sql(f"update public.suscripciones set plan_codigo = '{plan}', ciclo = '{ciclo}', vence_el = {vence}, "
        f"cancelada_en = {'now()' if cancelada else 'null'} where liga_id = '{TL}'")

# --- 1. Equipos (P1, P2, P5, P6, P4) ----------------------------------
for n in range(1, 4):
    req('POST', '/rest/v1/equipos', equipo(n), A)
s, r = req('POST', '/rest/v1/equipos', equipo(4), A)
check('Free Trial crea el equipo 4 (P1)', s == 201, r)
s, r = req('POST', '/rest/v1/equipos', equipo(5), A)
check('El quinto equipo se rechaza con LIMITE_PLAN:equipos:4 (P2)', s >= 400 and 'LIMITE_PLAN:equipos:4' in str(r), r)
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-1', {'nombre': 'Límite uno'}, A)
check('Editar un equipo estando en el límite sigue permitido (P6)', s == 200 and len(r) == 1, r)
req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-1', {'activo': False}, A)
s, r = req('POST', '/rest/v1/equipos', equipo(5), A)
check('Tras desactivar uno, cabe otro equipo', s == 201, r)
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-1', {'activo': True}, A)
check('Reactivar un equipo sin cupo se rechaza (P5)', s >= 400 and 'LIMITE_PLAN' in str(r), r)

# Dos altas simultáneas por el último cupo (P4)
req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-5', {'activo': False}, A)
errores = []
def alta(n):
    errores.append(sql_error(f"insert into public.equipos (nombre, slug, liga_id) values ('Carrera {n}', 'carrera-{n}', '{TL}')"))
hilos = [threading.Thread(target=alta, args=(n,)) for n in (1, 2)]
[h.start() for h in hilos]; [h.join() for h in hilos]
check('Dos altas simultáneas por el último cupo: entra una sola (P4)',
      contar('equipos') == 4 and sum(1 for e in errores if 'LIMITE_PLAN' in e) == 1, errores)

# --- 2. Jugadores: carga masiva (P3) ----------------------------------
sql(f"""insert into public.jugadores (nombre, slug, equipo, liga_id)
        select 'Jugador ' || g, 'jugador-' || g, 'Límite 2', '{TL}' from generate_series(1, 55) g""")
lote = [{'nombre': f'Masivo {n}', 'slug': f'masivo-{n}', 'equipo': 'Límite 2', 'liga_id': TL} for n in range(10)]
s, r = req('POST', '/rest/v1/jugadores', lote, A)
check('Carga masiva de 10 con 5 cupos: rechazada completa (P3)', s >= 400 and 'LIMITE_PLAN:jugadores:60' in str(r) and contar('jugadores') == 55, r)
s, r = req('POST', '/rest/v1/jugadores', lote[:5], A)
check('Carga masiva de 5 con 5 cupos: entra', s == 201 and contar('jugadores') == 60, r)

# --- 3. Bajada de plan (P7) -------------------------------------------
suscripcion('liga', 'mensual')
sql(f"""insert into public.equipos (nombre, slug, liga_id)
        select 'Extra ' || g, 'extra-' || g, '{TL}' from generate_series(1, 8) g""")
check('En Quinteto Liga caben 12 equipos', contar('equipos') == 12)
suscripcion('basico', 'mensual')
s, r = req('POST', '/rest/v1/equipos', equipo(13), A)
check('Bajada a Básico: los 12 se conservan y el 13 se rechaza (P7)', contar('equipos') == 12 and s >= 400 and 'LIMITE_PLAN:equipos:8' in str(r), r)
sql(f"update public.equipos set activo = false where liga_id = '{TL}' and slug like 'extra-%' and slug <= 'extra-5'")
s, r = req('POST', '/rest/v1/equipos', equipo(13), A)
check('Tras desactivar 5 (quedan 7), se puede crear uno (P7)', s == 201, r)
suscripcion()

# --- 4. Miembros (P8, base) -------------------------------------------
e = sql_error(f"insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TL}', '{ids['otro']}', 'Administrador')")
check('Free Trial: el segundo administrador se rechaza (P8, base)', 'LIMITE_PLAN:administradores:1' in e, e)
e = sql_error(f"insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TL}', '{ids['admin_demo']}', 'Administrador') on conflict do nothing")
check('Repetir el alta de un administrador existente (ON CONFLICT) no choca con el límite', e == '', e)
e = sql_error(f"insert into public.equipos (nombre, slug, liga_id) values ('Límite 2', 'limite-2', '{TL}') on conflict do nothing")
check('Repetir el alta de un equipo existente (ON CONFLICT) no choca con el límite', e == '', e)
e = sql_error(f"insert into public.miembros_liga (liga_id, usuario_id, rol, puede_planilla) values ('{TL}', '{ids['otro']}', 'Consulta', false)")
check('Un miembro de Consulta entra aunque no haya cupos', e == '', e)
e = sql_error(f"update public.miembros_liga set puede_planilla = true where liga_id = '{TL}' and usuario_id = '{ids['otro']}'")
check('Consulta → anotador ocupa el único cupo de anotador', e == '', e)
e = sql_error(f"update public.miembros_liga set rol = 'Administrador' where liga_id = '{TL}' and usuario_id = '{ids['otro']}'")
check('Pasar ese miembro a Administrador se rechaza (sin cupo)', 'LIMITE_PLAN:administradores:1' in e, e)

# --- 5. Plataforma (P20) ----------------------------------------------
t0 = sql("select now()::text as t")[0]['t']
s, r = req('POST', '/rest/v1/equipos', equipo(20), tok['plataforma'])
aud = sql(f"select count(*) as n from public.auditoria where liga_id = '{TL}' and accion = 'limite_excedido_por_plataforma' and ocurrido_en >= '{t0}'")[0]['n']
check('EMMI crea por encima del límite y queda auditado (P20)', s == 201 and aud >= 1, r)

# --- 6. Almacenamiento (P10) ------------------------------------------
def subir(ruta, token):
    return req('POST', f'/storage/v1/object/Equipos/{ruta}', raw=b'\x89PNG prueba', token=token, tipo='image/png', extra={'x-upsert': 'true'})[0]
check('Con espacio libre se sube un archivo', subir(f'{TL}/a.png', A) == 200)
sql("update public.planes set max_almacenamiento_mb = 0 where codigo = 'free_trial'")
check('Con el almacenamiento lleno la subida se rechaza (P10)', subir(f'{TL}/b.png', A) >= 400)
sql(f"update public.planes set max_almacenamiento_mb = {almacen_ft} where codigo = 'free_trial'")

# --- 7. Funciones del plan (P22, base) --------------------------------
s, r = rpc('funciones_liga', {'p_liga': TL})
check('Visitante ve las funciones del plan: Free Trial solo pdf_basico', s == 200 and r == ['pdf_basico'], r)
s, r = rpc('funciones_liga', {'p_liga': LIB})
check('LIBAVIME (Liga Pro) incluye estadísticas avanzadas e Instagram', s == 200 and 'estadisticas_avanzadas' in r and 'instagram' in r, r)
S = {'Authorization': 'Bearer ' + SEC}
s, r = req('POST', '/rest/v1/rpc/funcion_habilitada', {'p_liga': TL, 'p_funcion': 'instagram'}, key=SEC, extra=S)
check('Free Trial: Instagram no habilitado (servidor)', s == 200 and r is False, r)
s, r = req('POST', '/rest/v1/rpc/funcion_habilitada', {'p_liga': LIB, 'p_funcion': 'instagram'}, key=SEC, extra=S)
check('LIBAVIME: Instagram habilitado (servidor)', s == 200 and r is True, r)
for f, a in [('liga_puede_escribir', {'p_liga': TL}), ('funcion_habilitada', {'p_liga': TL, 'p_funcion': 'instagram'}), ('verificar_limite', {'p_liga': TL, 'p_recurso': 'equipos'})]:
    s, r = rpc(f, a, A)
    check(f'Un usuario no llama a {f} directamente', s >= 400, r)

# --- 8. Solo lectura (P13, P14, P24, P28) -----------------------------
suscripcion('free_trial', 'prueba', 'public.hoy_rd() - 7')
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-2', {'nombre': 'Gracia'}, A)
check('Prueba vencida hace 7 días: gracia, todavía escribe (P24)', s == 200 and len(r) == 1, r)
suscripcion('free_trial', 'prueba', 'public.hoy_rd() - 8')
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-2', {'nombre': 'Solo lectura'}, A)
check('Día 8 tras el vencimiento: UPDATE rechazado con SOLO_LECTURA (P13, P24)', s >= 400 and 'SOLO_LECTURA' in str(r), r)
s, r = req('POST', '/rest/v1/equipos', equipo(30), A)
check('Solo lectura: INSERT rechazado (P13)', s >= 400 and 'SOLO_LECTURA' in str(r), r)
s, r = req('DELETE', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-3', None, A)
check('Solo lectura: DELETE rechazado (P13)', s >= 400 and 'SOLO_LECTURA' in str(r), r)
s, r = req('POST', '/rest/v1/equipos', equipo(31), key=SEC, extra=S)
check('Solo lectura: también con la llave de servicio (APIs) (P13)', s >= 400 and 'SOLO_LECTURA' in str(r), r)
check('Solo lectura: Storage rechaza la subida (P13)', subir(f'{TL}/c.png', A) >= 400)
s, r = req('GET', f'/rest/v1/equipos?select=nombre&liga_id=eq.{TL}')
check('Solo lectura: el visitante sigue viendo los datos (P14)', s == 200 and len(r) >= 4, r)
s, r = rpc('funciones_liga', {'p_liga': TL})
check('Solo lectura: las funciones siguen consultables (para los PDF)', s == 200 and r == ['pdf_basico'], r)
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-2', {'nombre': 'Corregido por EMMI'}, tok['plataforma'])
check('Solo lectura: EMMI (plataforma) sí puede corregir', s == 200 and len(r) == 1, r)
suscripcion('basico', 'mensual', 'public.hoy_rd() - 1', cancelada=True)
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-2', {'nombre': 'Cancelada'}, A)
check('Cancelada, día siguiente al vencimiento: solo lectura sin gracia (P28)', s >= 400 and 'SOLO_LECTURA' in str(r), r)
suscripcion()
s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TL}&slug=eq.limite-2', {'nombre': 'Renovada'}, A)
check('Al renovar vuelve a escribir', s == 200 and len(r) == 1, r)

# --- 9. LIBAVIME (P21) ------------------------------------------------
lib = sql(f"select ciclo, vence_el from public.suscripciones where liga_id = '{LIB}'")[0]
s, r = req('GET', f'/rest/v1/equipos?select=id,color&liga_id=eq.{LIB}&limit=1', None, tok['admin_lib'])
eq_lib = r[0] if s == 200 and r else None
if eq_lib:
    s, r = req('PATCH', f"/rest/v1/equipos?id=eq.{eq_lib['id']}", {'color': eq_lib['color']}, tok['admin_lib'])
check('LIBAVIME en cortesía sin vencimiento sigue escribiendo (P21)',
      lib == {'ciclo': 'cortesia', 'vence_el': None} and eq_lib and s == 200 and len(r) == 1, r)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
