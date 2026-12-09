# Pruebas de la migración 018 (calendario de actividades del año). SOLO para
# el proyecto de PRUEBAS.
# Uso: python3 -I supabase/pruebas/actividades.py
#
# Cubre: visibilidad (pública para todos, "solo miembros" solo para la
# liga), escritura solo de administradores, validaciones, solo lectura por
# vencimiento, liga no visible y permisos de tabla.
#
# Crea una liga temporal (liga-temporal-actividades) y la borra al final.
# Cambia las contraseñas de admin_demo, admin_lib y consulta_planes.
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
TC = '00000000-0000-0000-0000-0000000d3e94'
SLUG = 'liga-temporal-actividades'
S = {'Authorization': 'Bearer ' + SEC}

def req(method, path, body=None, token=None, key=PUB, extra=None):
    h = {'apikey': key, 'Content-Type': 'application/json', 'Prefer': 'return=representation'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    r = urllib.request.Request(URL + path, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method)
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

res = []
def check(desc, ok, detalle=''):
    res.append(bool(ok)); print(('✅' if ok else '❌'), desc, '' if ok else f'  → {str(detalle)[:300]}')

ids, tok = {}, {}
for nombre, correo in [('admin', 'admin_demo@pruebas.quinteto.invalid'), ('otra', 'admin_lib@pruebas.quinteto.invalid'),
                       ('consulta', 'consulta_planes@pruebas.quinteto.invalid')]:
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crean aislamiento.py y planes.py)')
    ids[nombre] = fila[0]['id']; pw = secrets.token_urlsafe(18)
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra=S)
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
A = tok['admin']

def limpiar(momento):
    sql(f"""update public.suscripciones set ciclo = 'prueba', plan_codigo = 'free_trial', vence_el = public.hoy_rd() + 30 where liga_id = '{TC}';
            update public.ligas set estado = 'activa' where id = '{TC}';
            delete from public.ligas where id = '{TC}' and slug = '{SLUG}';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)
sql(f"""insert into public.ligas (id, slug, nombre, estado) values ('{TC}', '{SLUG}', 'Liga Temporal Actividades', 'activa');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TC}', '{ids['admin']}', 'Administrador');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TC}', '{ids['consulta']}', 'Consulta');""")

def actividad(**k):
    base = {'liga_id': TC, 'tipo': 'aniversario', 'titulo': 'Aniversario de la liga', 'fecha_inicio': '2027-03-12', 'publica': True}
    base.update(k); return base
def ver(token=None):
    s, r = req('GET', f'/rest/v1/actividades_liga?select=titulo,publica&liga_id=eq.{TC}&order=fecha_inicio', None, token)
    return sorted(x['titulo'] for x in r) if s == 200 else r

# --- 1. Escritura del administrador -----------------------------------
s, r = req('POST', '/rest/v1/actividades_liga', actividad(), A)
check('El administrador crea una actividad pública (aniversario)', s == 201, r)
s, r = req('POST', '/rest/v1/actividades_liga', actividad(tipo='viaje_nacional', titulo='Viaje familiar', fecha_inicio='2027-07-10', fecha_fin='2027-07-12', publica=False), A)
privada = r[0]['id'] if s == 201 else None
check('…y una solo para miembros (viaje de varios días)', s == 201, r)
s, r = req('POST', '/rest/v1/actividades_liga', actividad(tipo='amistoso', titulo='Amistoso', fecha_inicio='2027-05-01', rival='Club Invitado', resultado='78-70'), A)
check('…y un amistoso con rival y resultado', s == 201, r)

# --- 2. Visibilidad ---------------------------------------------------
check('Un visitante ve solo las públicas', ver() == ['Amistoso', 'Aniversario de la liga'], ver())
check('Un miembro de Consulta ve también las de solo miembros', ver(tok['consulta']) == ['Amistoso', 'Aniversario de la liga', 'Viaje familiar'], ver(tok['consulta']))
check('El admin de otra liga ve solo las públicas', ver(tok['otra']) == ['Amistoso', 'Aniversario de la liga'], ver(tok['otra']))

# --- 3. Quién no escribe ----------------------------------------------
s, r = req('POST', '/rest/v1/actividades_liga', actividad(titulo='Intruso'), tok['consulta'])
check('Un miembro de Consulta NO crea actividades', s >= 400, r)
s, r = req('POST', '/rest/v1/actividades_liga', actividad(titulo='Intruso'), tok['otra'])
check('El admin de otra liga NO crea actividades', s >= 400, r)
s, r = req('POST', '/rest/v1/actividades_liga', actividad(titulo='Intruso'))
check('Un visitante NO crea actividades', s >= 400, r)
s, r = req('PATCH', f'/rest/v1/actividades_liga?id=eq.{privada}', {'titulo': 'Cambiado'}, tok['consulta'])
check('Un miembro de Consulta NO edita', s == 200 and r == [], r)
s, r = req('DELETE', f'/rest/v1/actividades_liga?id=eq.{privada}', None, tok['otra'])
check('El admin de otra liga NO borra', sql(f"select count(*) as n from public.actividades_liga where id = {privada}")[0]['n'] == 1, r)

# --- 4. Validaciones --------------------------------------------------
s, r = req('POST', '/rest/v1/actividades_liga', actividad(fecha_inicio='2027-07-12', fecha_fin='2027-07-10'), A)
check('La fecha de fin no puede ser anterior a la de inicio', s >= 400 and 'actividades_fechas_check' in str(r), r)
s, r = req('POST', '/rest/v1/actividades_liga', actividad(tipo='fiesta_sorpresa'), A)
check('Solo se admiten los tipos definidos', s >= 400 and 'actividades_tipo_check' in str(r), r)
s, r = req('POST', '/rest/v1/actividades_liga', actividad(titulo='   '), A)
check('El título no puede estar vacío', s >= 400 and 'actividades_textos_check' in str(r), r)

# --- 5. Edición, solo lectura y liga no visible -----------------------
antes = sql(f"select actualizado_en::text as t from public.actividades_liga where id = {privada}")[0]['t']
s, r = req('PATCH', f'/rest/v1/actividades_liga?id=eq.{privada}', {'lugar': 'Jarabacoa'}, A)
despues = sql(f"select actualizado_en::text as t from public.actividades_liga where id = {privada}")[0]['t']
check('El administrador edita y se actualiza la fecha de cambio', s == 200 and len(r) == 1 and despues != antes, r)
sql(f"update public.suscripciones set ciclo = 'mensual', plan_codigo = 'basico', vence_el = public.hoy_rd() - 20 where liga_id = '{TC}'")
s, r = req('POST', '/rest/v1/actividades_liga', actividad(titulo='En solo lectura'), A)
check('Liga en solo lectura: no se crean actividades', s >= 400 and 'SOLO_LECTURA' in str(r), r)
check('…pero el público las sigue viendo', ver() == ['Amistoso', 'Aniversario de la liga'], ver())
sql(f"update public.suscripciones set ciclo = 'prueba', plan_codigo = 'free_trial', vence_el = public.hoy_rd() + 30 where liga_id = '{TC}'")
sql(f"update public.ligas set estado = 'suspendida' where id = '{TC}'")
check('Liga suspendida: el público no ve sus actividades', ver() == [], ver())
sql(f"update public.ligas set estado = 'activa' where id = '{TC}'")

# --- 6. Permisos de tabla ---------------------------------------------
p = sql("select has_table_privilege('anon', 'public.actividades_liga', 'TRUNCATE') as a, has_table_privilege('authenticated', 'public.actividades_liga', 'TRUNCATE') as b, has_table_privilege('anon', 'public.actividades_liga', 'INSERT') as c")[0]
check('Nadie puede vaciar la tabla y el visitante no tiene permiso de insertar', p == {'a': False, 'b': False, 'c': False}, p)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
