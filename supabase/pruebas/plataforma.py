# Pruebas de la Fase 3 (plataforma, miembros, acceso al panel) a través del
# sitio en local. SOLO contra el proyecto de PRUEBAS.
# Requisitos: haber corrido aislamiento.py (crea ligas/usuarios de prueba) y
# tener el sitio corriendo en http://localhost:3931 apuntando a pruebas.
# Los casos de trigger (último administrador a nivel de base de datos) requieren
# la migración 007 aplicada en PRUEBAS.
# Uso: python3 -I supabase/pruebas/plataforma.py
import json, re, secrets, sys, urllib.request, urllib.error, http.cookiejar

def env(p):
    d = {}
    for l in open(p):
        l = l.strip()
        if l and not l.startswith('#') and '=' in l:
            k, v = l.split('=', 1); d[k] = v
    return d

E = env('.env.pruebas'); assert E['PRUEBAS_SUPABASE_REF'] == 'nhqupfhsilhvrzvgjdoo'
SUPA = E['PRUEBAS_SUPABASE_URL']; SEC = E['PRUEBAS_SUPABASE_SERVICE_ROLE_KEY']
SITIO = 'http://localhost:3931'

REF_PRUEBAS = 'nhqupfhsilhvrzvgjdoo'

class ErrorHTTP(Exception):
    """Error HTTP con el cuerpo de la respuesta (sin secretos)."""
    def __init__(self, donde, codigo, cuerpo):
        self.codigo, self.cuerpo = codigo, cuerpo
        super().__init__(f'{donde}: HTTP {codigo}: {cuerpo}')

def ocultar(texto):
    """Quita claves y tokens de un texto antes de mostrarlo."""
    for k in ('SUPABASE_ACCESS_TOKEN', 'PRUEBAS_SUPABASE_SERVICE_ROLE_KEY', 'PRUEBAS_SUPABASE_ANON_KEY'):
        if E.get(k): texto = texto.replace(E[k], f'[{k}]')
    texto = re.sub(r'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '[jwt]', texto)
    return re.sub(r'sbp_[A-Za-z0-9]+', '[token]', texto)

def abrir(req, donde, timeout=120):
    try:
        return urllib.request.urlopen(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        raise ErrorHTTP(donde, e.code, ocultar(e.read().decode(errors='replace'))[:2000]) from None

def sql(q):
    # Verifica el proyecto antes de cada consulta o escritura.
    if E.get('PRUEBAS_SUPABASE_REF') != REF_PRUEBAS or REF_PRUEBAS not in E.get('PRUEBAS_SUPABASE_URL', ''):
        sys.exit('DETENIDO: .env.pruebas no apunta al proyecto de PRUEBAS')
    b = json.dumps({'query': q, 'read_only': False}).encode()
    r = urllib.request.Request(f"https://api.supabase.com/v1/projects/{REF_PRUEBAS}/database/query", data=b,
        headers={'Authorization': 'Bearer ' + E['SUPABASE_ACCESS_TOKEN'], 'Content-Type': 'application/json', 'User-Agent': 'quinteto-pruebas'})
    return json.load(abrir(r, 'SQL'))

def nueva_clave(correo):
    uid = sql(f"select id from auth.users where email='{correo}'")[0]['id']
    pw = secrets.token_urlsafe(18)
    r = urllib.request.Request(f'{SUPA}/auth/v1/admin/users/{uid}', data=json.dumps({'password': pw}).encode(), method='PUT',
        headers={'apikey': SEC, 'Authorization': 'Bearer ' + SEC, 'Content-Type': 'application/json'})
    abrir(r, 'Auth: cambiar contraseña', timeout=60)
    return uid, pw

class Navegador:
    """Sesión con cookies, como un navegador."""
    def __init__(self):
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()), SinRedireccion())
    def pedir(self, metodo, ruta, cuerpo=None):
        r = urllib.request.Request(SITIO + ruta, data=json.dumps(cuerpo).encode() if cuerpo is not None else None, method=metodo,
            headers={'Content-Type': 'application/json'})
        try:
            resp = self.op.open(r, timeout=120); t = resp.read().decode(); s = resp.status
        except urllib.error.HTTPError as e:
            t = e.read().decode(); s = e.code
        try: return s, json.loads(t)
        except Exception: return s, t
    def entrar(self, correo, pw):
        s, _ = self.pedir('POST', '/api/auth/login', {'email': correo, 'password': pw}); assert s == 200, (correo, s)

class SinRedireccion(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None

res = []; omitidas = []
def check(desc, ok, extra=''):
    res.append(bool(ok)); print(('✅' if ok else '❌'), desc, ('' if ok else f'  → {extra}'))

C = {n: f'{n}@pruebas.quinteto.invalid' for n in ['admin_lib', 'admin_demo', 'planilla_demo', 'plataforma']}
U = {}; N = {}; P = {}
for n, c in C.items():
    uid, pw = nueva_clave(c); U[n] = uid; P[n] = pw; N[n] = Navegador(); N[n].entrar(c, pw)
anon = Navegador()

# Limpieza de corridas anteriores: SOLO la liga de prueba liga-nueva (y lo
# que depende de ella) y las solicitudes de direcciones @pruebas.quinteto.invalid.
# Orden según las claves foráneas: estadisticas_partido → partidos → jugadores
# → equipos → libavime_disenos → libavime_configuracion → admin_temporadas →
# ligas (miembros_liga se borra en cascada; la 007 permite las cascadas).
# Todo en un único bloque DO (atómico): si una comprobación falla, no se borra nada.
DEPENDIENTES = ['estadisticas_partido', 'partidos', 'jugadores', 'equipos',
                'libavime_disenos', 'libavime_configuracion', 'admin_temporadas', 'miembros_liga']
def inventario_limpieza():
    cols = ', '.join(f"(select count(*) from {x} where liga_id in (select id from l)) as {x}" for x in DEPENDIENTES)
    return sql("with l as (select id from ligas where slug = 'liga-nueva') "
               f"select (select count(*) from ligas where slug = 'liga-nueva') as ligas, {cols}, "
               "(select count(*) from solicitudes_liga where contacto_correo like '%@pruebas.quinteto.invalid') as solicitudes_prueba")[0]
ORDEN = ['ligas'] + DEPENDIENTES + ['solicitudes_prueba']
antes = inventario_limpieza()
print('— Limpieza inicial (inventario):', ', '.join(f'{k}={antes[k]}' for k in ORDEN))
esperado = '/'.join(str(antes[k]) for k in ORDEN)
bloque = """
do $$
declare
  v_liga uuid; v_n bigint; v_real text; r record;
begin
  select count(*) into v_n from public.ligas where slug = 'liga-nueva';
  if v_n > 1 then raise exception 'limpieza: hay % ligas liga-nueva', v_n; end if;
  select id into v_liga from public.ligas where slug = 'liga-nueva';
  if v_liga is not null then
    if v_liga in ('00000000-0000-0000-0000-00000000a001', '00000000-0000-0000-0000-0000000d3e01',
                  '00000000-0000-0000-0000-0000000d3e02') then
      raise exception 'limpieza: liga-nueva tiene el id de una liga protegida';
    end if;
    if not exists (select 1 from public.solicitudes_liga
                   where liga_id = v_liga and contacto_correo like '%@pruebas.quinteto.invalid') then
      raise exception 'limpieza: no consta que liga-nueva venga de una solicitud de prueba';
    end if;
    if exists (select 1 from public.solicitudes_liga
               where liga_id = v_liga and contacto_correo not like '%@pruebas.quinteto.invalid') then
      raise exception 'limpieza: liga-nueva está enlazada a una solicitud que no es de prueba';
    end if;
    if exists (select 1 from public.miembros_liga m left join auth.users u on u.id = m.usuario_id
               where m.liga_id = v_liga and coalesce(u.email, '') not like '%@pruebas.quinteto.invalid') then
      raise exception 'limpieza: liga-nueva tiene miembros que no son cuentas de prueba';
    end if;
    -- Datos en tablas con clave hacia ligas que esta limpieza no contempla.
    for r in
      select c.conrelid::regclass::text as tabla, a.attname as columna
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      join pg_class cl on cl.oid = c.conrelid
      join pg_namespace ns on ns.oid = cl.relnamespace
      where c.contype = 'f' and c.confrelid = 'public.ligas'::regclass
        and not (ns.nspname = 'public' and cl.relname in (LISTA_CONOCIDA))
    loop
      execute format('select count(*) from %s where %I = $1', r.tabla, r.columna) into v_n using v_liga;
      if v_n > 0 then raise exception 'limpieza: datos inesperados en %', r.tabla; end if;
    end loop;
  end if;
  -- Los conteos deben ser los del inventario mostrado.
  select concat_ws('/',
    (select count(*) from public.ligas where slug = 'liga-nueva'),
    CONTEOS,
    (select count(*) from public.solicitudes_liga where contacto_correo like '%@pruebas.quinteto.invalid'))
  into v_real;
  if v_real <> 'ESPERADO' then
    raise exception 'limpieza: el inventario cambió (% en vez de ESPERADO)', v_real;
  end if;
  if v_liga is not null then
    delete from public.estadisticas_partido   where liga_id = v_liga;
    delete from public.partidos               where liga_id = v_liga;
    delete from public.jugadores              where liga_id = v_liga;
    delete from public.equipos                where liga_id = v_liga;
    delete from public.libavime_disenos       where liga_id = v_liga;
    delete from public.libavime_configuracion where liga_id = v_liga;
    delete from public.admin_temporadas       where liga_id = v_liga;
    delete from public.ligas                  where id = v_liga;   -- miembros_liga en cascada
  end if;
  delete from public.solicitudes_liga where contacto_correo like '%@pruebas.quinteto.invalid';
end $$;
"""
bloque = (bloque
  # suscripciones y notificaciones (012) nacen con la liga y se borran en cascada con ella.
  .replace('LISTA_CONOCIDA', ', '.join(f"'{x}'" for x in DEPENDIENTES + ['solicitudes_liga', 'suscripciones', 'notificaciones']))
  .replace('CONTEOS', ', '.join(f"(select count(*) from public.{x} where liga_id = v_liga)" for x in DEPENDIENTES))
  .replace('ESPERADO', esperado))
try:
    sql(bloque)
except ErrorHTTP as e:
    sys.exit(f'DETENIDO: la limpieza inicial no se hizo (no se borró nada).\n{e}')
despues = inventario_limpieza()
print('— Limpieza inicial (después):', ', '.join(f'{k}={despues[k]}' for k in ORDEN))
if any(despues[k] for k in ORDEN):
    sys.exit('DETENIDO: la limpieza no dejó a cero los datos de prueba previstos')

print('— Solicitudes públicas')
s, _ = anon.pedir('GET', '/registro'); check('Formulario público /registro abre sin sesión', s == 200)
s, _ = anon.pedir('GET', '/ligas'); check('Directorio público /ligas abre sin sesión', s == 200)
sol = {'nombre_liga': 'Liga Nueva de Pruebas', 'slug_deseado': 'liga-nueva', 'ciudad': 'Santiago',
       'contacto_nombre': 'Persona Planilla', 'contacto_correo': C['planilla_demo'], 'mensaje': 'Somos 6 equipos.'}
s, _ = anon.pedir('POST', '/api/solicitudes', sol); check('Visitante envía una solicitud', s == 201, s)
s, _ = anon.pedir('POST', '/api/solicitudes', {**sol, 'sitio_web': 'spam'})
n_trampa = sql("select count(*) c from solicitudes_liga where contacto_correo like '%pruebas.quinteto.invalid'")[0]['c']
check('El campo trampa descarta robots sin guardar nada', s == 201 and n_trampa == 1, n_trampa)
s, _ = anon.pedir('POST', '/api/solicitudes', {**sol, 'contacto_correo': 'no-es-correo'}); check('Correo inválido rechazado', s == 400, s)
anon.pedir('POST', '/api/solicitudes', sol); anon.pedir('POST', '/api/solicitudes', sol)
s, _ = anon.pedir('POST', '/api/solicitudes', sol); check('Máximo 3 solicitudes pendientes por correo', s == 429, s)

print('— Panel de plataforma')
s, _ = anon.pedir('GET', '/plataforma'); check('Panel /plataforma exige iniciar sesión', s in (302, 307), s)
s, _ = N['admin_demo'].pedir('GET', '/api/plataforma'); check('Un admin de liga NO entra a la API de plataforma', s == 403, s)
s, d = N['plataforma'].pedir('GET', '/api/plataforma')
pend = [x for x in d.get('solicitudes', []) if x['estado'] == 'pendiente' and x['contacto_correo'] == C['planilla_demo']] if s == 200 else []
check('La administradora de plataforma ve las solicitudes', s == 200 and len(pend) >= 1, s)
sid = pend[0]['id']
s, d = N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'aprobar', 'solicitud_id': sid, 'slug': 'admin'})
check('No permite usar una dirección reservada (/admin)', s == 409, (s, d))
s, d = N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'aprobar', 'solicitud_id': sid, 'slug': 'libavime'})
check('No permite una dirección ya usada (/libavime)', s == 409, (s, d))
s, d = N['admin_demo'].pedir('POST', '/api/plataforma', {'accion': 'aprobar', 'solicitud_id': sid, 'slug': 'liga-nueva'})
check('Un admin de liga NO puede aprobar ligas', s == 403, s)
s, d = N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'aprobar', 'solicitud_id': sid, 'slug': 'liga-nueva'})
check('Aprobar crea la liga', s == 201, (s, d))
fila = sql("select l.estado, (select count(*) from admin_temporadas t where t.liga_id=l.id and t.activa) temporadas, "
           f"(select rol from miembros_liga m where m.liga_id=l.id and m.usuario_id='{U['planilla_demo']}') rol "
           "from ligas l where slug='liga-nueva'")[0]
check('…activa, con su primera temporada y el contacto como Administrador', fila == {'estado': 'activa', 'temporadas': 1, 'rol': 'Administrador'}, fila)
s, _ = anon.pedir('GET', '/liga-nueva'); check('La página pública de la liga nueva abre', s == 200, s)
s, d = N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'aprobar', 'solicitud_id': sid, 'slug': 'otra'})
cuenta_liga_nueva = sql("select count(*) as n from ligas where slug='liga-nueva'")[0]['n']
check('Una solicitud ya aprobada se rechaza y conserva una sola liga',
      s == 409 and d.get('error') == 'Esta solicitud ya fue revisada.'
      and cuenta_liga_nueva == 1, (s, d, cuenta_liga_nueva))
lib_id = '00000000-0000-0000-0000-00000000a001'
s, d = N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'estado', 'liga_id': lib_id, 'estado': 'suspendida'})
check('No se puede suspender la liga principal por accidente', s == 409, s)
nueva = sql("select id from ligas where slug='liga-nueva'")[0]['id']
N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'estado', 'liga_id': nueva, 'estado': 'suspendida'})
s, _ = anon.pedir('GET', '/liga-nueva'); check('Una liga suspendida deja de ser pública', s == 404, s)
N['plataforma'].pedir('POST', '/api/plataforma', {'accion': 'estado', 'liga_id': nueva, 'estado': 'activa'})

print('— Acceso al panel de cada liga')
s, t = N['admin_lib'].pedir('GET', '/liga-demo/admin')
check('Admin de LIBAVIME ve "Sin acceso" en el panel de otra liga', s == 200 and 'Sin acceso' in str(t), s)
s, t = N['admin_demo'].pedir('GET', '/liga-demo/admin')
check('Admin de la liga demo entra a su panel', s == 200 and 'Sin acceso' not in str(t), s)

print('— Miembros')
s, d = N['admin_demo'].pedir('GET', '/api/ligas/miembros?liga=liga-demo'); check('Admin lista los miembros de su liga', s == 200 and len(d.get('miembros', [])) >= 2, s)
# Aislamiento: los datos del sistema anterior (admin_usuarios) son solo de LIBAVIME.
claves_lib = {'solo_sistema_anterior', 'acceso_heredado', 'rol_heredado', 'correo_respaldo'}
fugas = sorted(claves_lib & (set(d.keys()) | {k for m in d.get('miembros', []) for k in m}))
check('Otra liga NO recibe datos del sistema anterior de LIBAVIME', s == 200 and not fugas, fugas)
s, _ = N['planilla_demo'].pedir('GET', '/api/ligas/miembros?liga=liga-demo'); check('Planilla NO puede ver/gestionar miembros', s == 403, s)
s, _ = N['admin_demo'].pedir('GET', '/api/ligas/miembros?liga=libavime'); check('Admin demo NO gestiona miembros de LIBAVIME', s == 403, s)
s, d = N['admin_demo'].pedir('POST', '/api/ligas/miembros?liga=liga-demo', {'nombre': 'Admin Lib', 'correo': C['admin_lib'], 'rol': 'Consulta'})
check('Invitar a alguien que ya tiene cuenta lo agrega sin correo', s == 201 and d.get('invitado') is False, (s, d))
s, d = N['admin_demo'].pedir('PATCH', '/api/ligas/miembros?liga=liga-demo', {'usuario_id': U['admin_demo'], 'rol': 'Consulta'})
check('No se puede degradar al último administrador', s == 409, s)
s, d = N['admin_demo'].pedir('DELETE', f"/api/ligas/miembros?liga=liga-demo&usuario={U['admin_demo']}")
check('No se puede quitar al último administrador', s == 409, s)
# Desde la 013 (Fase C): liga-demo está en Free Trial (1 anotador) y ya tiene
# más, así que pasar a Planilla se rechaza con un mensaje claro.
s, d = N['admin_demo'].pedir('PATCH', '/api/ligas/miembros?liga=liga-demo', {'usuario_id': U['admin_lib'], 'rol': 'Planilla'})
check('Cambiar a un rol sin cupo en el plan → 402 con mensaje del límite', s == 402 and 'anotador' in str(d.get('error', '')), (s, d))
s, d = N['admin_demo'].pedir('PATCH', '/api/ligas/miembros?liga=liga-demo', {'usuario_id': U['admin_lib'], 'rol': 'Consulta'})
check('Cambiar el rol de un miembro (a uno que no ocupa cupo)', s == 200, s)
s, t = N['admin_lib'].pedir('GET', '/liga-demo/admin')
check('…y con ese rol ya entra al panel de la liga demo', s == 200 and 'Sin acceso' not in str(t), s)
s, d = N['admin_demo'].pedir('DELETE', f"/api/ligas/miembros?liga=liga-demo&usuario={U['admin_lib']}")
check('Quitar un miembro', s == 200, s)
s, t = N['admin_lib'].pedir('GET', '/liga-demo/admin')
check('…y pierde el acceso al panel', 'Sin acceso' in str(t), s)

print('— Membresías: duplicados, reactivación y roles')
DEMO = '00000000-0000-0000-0000-0000000d3e01'; LIB = '00000000-0000-0000-0000-00000000a001'
API = '/api/ligas/miembros?liga=liga-demo'
inv = {'nombre': 'Admin Lib', 'correo': C['admin_lib']}
# 9b va antes del caso 1: en este punto admin_lib acaba de salir de liga-demo
# y sigue siendo miembro de LIBAVIME (fixture de aislamiento.py), sin crear cuentas.
ajeno = sql(f"select usuario_id, rol from miembros_liga where liga_id='{LIB}' and usuario_id not in (select usuario_id from miembros_liga where liga_id='{DEMO}') order by (usuario_id = '{U['admin_lib']}') desc limit 1")
if ajeno:
    s, _ = N['admin_demo'].pedir('PATCH', API, {'usuario_id': ajeno[0]['usuario_id'], 'rol': 'Consulta'})
    rol = sql(f"select rol from miembros_liga where liga_id='{LIB}' and usuario_id='{ajeno[0]['usuario_id']}'")[0]['rol']
    check('9b. Entre ligas: PATCH a un miembro solo de LIBAVIME → 404 y su rol no cambia', s == 404 and rol == ajeno[0]['rol'], (s, rol))
else:
    omitidas.append('9b'); print('⚠️  9b OMITIDA (no ejecutada): no hay miembros que sean solo de LIBAVIME')
s, d = N['admin_demo'].pedir('POST', API, {**inv, 'rol': 'Consulta'})
check('1. Agregar a admin_lib como Consulta', s == 201, (s, d))
s, d = N['admin_demo'].pedir('POST', API, {**inv, 'rol': 'Administrador'})
rol = sql(f"select rol from miembros_liga where liga_id='{DEMO}' and usuario_id='{U['admin_lib']}'")[0]['rol']
check('2. Duplicado activo: 409 ya_es_miembro y el rol no cambia', s == 409 and d.get('codigo') == 'ya_es_miembro' and rol == 'Consulta', (s, d, rol))

# Estado completo de las membresías de liga-demo: las peticiones rechazadas no deben cambiarlo.
def estado_demo():
    return sql(f"select usuario_id, rol, activo, puede_planilla from miembros_liga where liga_id='{DEMO}' order by usuario_id")
def rol_admin_lib():
    return sql(f"select rol from miembros_liga where liga_id='{DEMO}' and usuario_id='{U['admin_lib']}'")[0]['rol']

# G3. Sin sesión, las cuatro operaciones de la API de miembros (cuerpos válidos, usuario_id real) → 401.
antes = estado_demo()
g3 = [anon.pedir('GET', API)[0],
      anon.pedir('POST', API, {**inv, 'rol': 'Administrador'})[0],
      anon.pedir('PATCH', API, {'usuario_id': U['admin_lib'], 'rol': 'Administrador'})[0],
      anon.pedir('DELETE', f"{API}&usuario={U['admin_lib']}")[0]]
despues = estado_demo()
check('G3. Sin sesión: GET, POST, PATCH y DELETE de /api/ligas/miembros → 401 en las cuatro', g3 == [401] * 4, g3)
check('G3. …y las membresías de liga-demo no cambian (filas, rol, activo, planilla)', despues == antes, (len(antes), len(despues)))

# G4a. admin_lib es Consulta en liga-demo e intenta hacerse Administrador por la API → 403.
antes = estado_demo()
s, _ = N['admin_lib'].pedir('PATCH', API, {'usuario_id': U['admin_lib'], 'rol': 'Administrador'})
rol = rol_admin_lib()
check('G4a. Consulta cambia su propio rol por la API → 403, sigue Consulta y nada cambia',
      s == 403 and rol == 'Consulta' and estado_demo() == antes, (s, rol))

# G4b. Lo mismo por la API REST de Supabase, con el token de admin_lib → 0 filas o 401/403.
assert REF_PRUEBAS in SUPA, 'DETENIDO: la URL REST no es la de PRUEBAS'
ANON = E['PRUEBAS_SUPABASE_ANON_KEY']
r = urllib.request.Request(f'{SUPA}/auth/v1/token?grant_type=password', method='POST',
    data=json.dumps({'email': C['admin_lib'], 'password': P['admin_lib']}).encode(),
    headers={'apikey': ANON, 'Content-Type': 'application/json'})
tok = json.load(abrir(r, 'Auth: token de admin_lib', timeout=60))['access_token']
antes = estado_demo()
r = urllib.request.Request(f"{SUPA}/rest/v1/miembros_liga?liga_id=eq.{DEMO}&usuario_id=eq.{U['admin_lib']}", method='PATCH',
    data=json.dumps({'rol': 'Administrador'}).encode(),
    headers={'apikey': ANON, 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json', 'Prefer': 'return=representation'})
try:
    resp = abrir(r, 'REST: PATCH miembros_liga', timeout=60); s, cuerpo = resp.status, json.load(resp)
except ErrorHTTP as e:
    s, cuerpo = e.codigo, e.cuerpo
rol = rol_admin_lib()
check('G4b. Consulta cambia su propio rol por REST → 0 filas (o 401/403), sigue Consulta y nada cambia',
      ((s == 200 and cuerpo == []) or s in (401, 403)) and rol == 'Consulta' and estado_demo() == antes, (s, str(cuerpo)[:200], rol))
s1, _ = N['admin_lib'].pedir('GET', API)
s2, _ = N['admin_lib'].pedir('POST', API, {**inv, 'rol': 'Consulta'})
check('3. Consulta no gestiona miembros (GET y POST 403)', s1 == 403 and s2 == 403, (s1, s2))
s1, _ = N['planilla_demo'].pedir('POST', API, {**inv, 'rol': 'Consulta'})
s2, _ = N['planilla_demo'].pedir('PATCH', API, {'usuario_id': U['admin_lib'], 'rol': 'Administrador'})
check('4. Planilla no gestiona miembros (POST y PATCH 403)', s1 == 403 and s2 == 403, (s1, s2))
s, d = N['admin_demo'].pedir('PATCH', API, {'usuario_id': U['admin_lib'], 'activo': False})
check('5. Desactivar a un miembro', s == 200, (s, d))
s, d = N['admin_demo'].pedir('POST', API, {**inv, 'rol': 'Consulta'})
act = sql(f"select activo from miembros_liga where liga_id='{DEMO}' and usuario_id='{U['admin_lib']}'")[0]['activo']
check('6. Invitar a un desactivado: 409 miembro_inactivo y sigue inactivo', s == 409 and d.get('codigo') == 'miembro_inactivo' and act is False, (s, d, act))
s, d = N['admin_demo'].pedir('PATCH', API, {'usuario_id': U['admin_lib'], 'activo': True})
act = sql(f"select activo from miembros_liga where liga_id='{DEMO}' and usuario_id='{U['admin_lib']}'")[0]['activo']
check('7. Reactivación explícita', s == 200 and act is True, (s, act))
s, d = N['admin_demo'].pedir('POST', API, {'nombre': 'Admin Demo', 'correo': C['admin_demo'], 'rol': 'Consulta'})
rol = sql(f"select rol from miembros_liga where liga_id='{DEMO}' and usuario_id='{U['admin_demo']}'")[0]['rol']
check('8. Invitar al último admin como Consulta: 409 y sigue Administrador', s == 409 and rol == 'Administrador', (s, rol))
s, _ = N['admin_demo'].pedir('POST', API, {**inv, 'rol': 'Consulta', 'liga': 'libavime'})
check('9a. Entre ligas: POST con liga=libavime en el cuerpo → 403', s == 403, s)
# 10. Requiere la migración 007 (trigger ultimo_administrador) aplicada en PRUEBAS
try:
    sql(f"update miembros_liga set rol='Consulta' where liga_id='{DEMO}' and usuario_id='{U['admin_demo']}'")
    # Sin 007 el cambio se aplicó: se deshace para no afectar al resto de pruebas.
    sql(f"update miembros_liga set rol='Administrador', activo=true where liga_id='{DEMO}' and usuario_id='{U['admin_demo']}'")
    check('10. Trigger: la base de datos impide degradar al último administrador (requiere 007)', False, 'no falló')
except ErrorHTTP as e:
    cuerpo = e.cuerpo
    check('10. Trigger: la base de datos impide degradar al último administrador (requiere 007)', 'ultimo_administrador' in cuerpo, cuerpo[:200])
s, d = N['admin_lib'].pedir('GET', '/api/ligas/miembros?liga=libavime')
check('11. LIBAVIME: miembros con acceso_heredado y lista solo_sistema_anterior',
      s == 200 and all('acceso_heredado' in m for m in d.get('miembros', [])) and isinstance(d.get('solo_sistema_anterior'), list), (s, str(d)[:200]))
s, _ = N['admin_demo'].pedir('DELETE', f"/api/ligas/miembros?liga=liga-demo&usuario={U['admin_lib']}")
check('12. Limpieza: quitar a admin_lib de liga-demo', s == 200, s)

print(f"\nResultado: {sum(res)}/{len(res)} pruebas superadas" + (f" · {len(omitidas)} OMITIDA(S): {', '.join(omitidas)}" if omitidas else ""))
# 1 = algún caso falló o no se ejecutó ninguno · 2 = todo lo ejecutado pasó, pero hubo casos omitidos
sys.exit(1 if not res or not all(res) else (2 if omitidas else 0))
