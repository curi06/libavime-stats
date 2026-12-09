# Pruebas de la migración 012 (planes y suscripciones, fase B: modo
# observación). SOLO para el proyecto de PRUEBAS.
# Uso: python3 -I supabase/pruebas/planes.py
#
# Cubre: catálogo y suscripción inicial (Decisiones 1 y 6), estados calculados
# (prueba, activa, gracia, solo lectura, cortesía; Decisión 5 y P11/P12/P13/
# P24/P28 en su parte de cálculo), consumo solo de activos y sin Consulta
# (P23, P27; Decisiones 2 y 9) y permisos de las funciones (P19). Desde la 013
# comprueba además que solo lectura bloquea; el resto del motor está en
# limites.py.
#
# Mueve temporalmente la suscripción de liga-demo y la restaura al final;
# crea y borra un miembro de Consulta, un equipo y un jugador en liga-demo,
# y una liga temporal. Cambia las contraseñas de admin_lib, admin_demo y
# planilla_demo.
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
LIB = '00000000-0000-0000-0000-00000000a001'
DEMO = '00000000-0000-0000-0000-0000000d3e01'
TEMPORAL = '00000000-0000-0000-0000-0000000d3e99'
EQUIPO, JUGADOR = 'Equipo Planes', 'Jugador Planes'
CORREO_CONSULTA = 'consulta_planes@pruebas.quinteto.invalid'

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
    return json.load(urllib.request.urlopen(r, timeout=120))

res = []
def check(desc, ok):
    res.append(bool(ok)); print(('✅' if ok else '❌'), desc)

def rpc(nombre, args, token=None):
    return req('POST', f'/rest/v1/rpc/{nombre}', args, token)

# --- Cuentas ----------------------------------------------------------
ids, tok = {}, {}
for nombre in ['admin_lib', 'admin_demo', 'planilla_demo']:
    correo = f'{nombre}@pruebas.quinteto.invalid'; pw = secrets.token_urlsafe(18)
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crea aislamiento.py)')
    ids[nombre] = fila[0]['id']
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']

# Cuenta de Consulta (se crea si falta)
pw_c = secrets.token_urlsafe(18)
fila = sql(f"select id from auth.users where email = '{CORREO_CONSULTA}'")
if fila:
    ids['consulta'] = fila[0]['id']
    req('PUT', f"/auth/v1/admin/users/{ids['consulta']}", {'password': pw_c}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
else:
    s, r = req('POST', '/auth/v1/admin/users', {'email': CORREO_CONSULTA, 'password': pw_c, 'email_confirm': True}, key=SEC, extra={'Authorization': 'Bearer ' + SEC})
    ids['consulta'] = r['id']

# --- Estado previo y limpieza -----------------------------------------
sus_demo = sql(f"select plan_codigo, ciclo, inicio_el, vence_el, cancelada_en from public.suscripciones where liga_id = '{DEMO}'")
if not sus_demo: sys.exit('DETENIDO: liga-demo no tiene suscripción (¿falta la 012?)')
sus_demo = sus_demo[0]

def lit(v): return 'null' if v is None else f"'{v}'"

def limpiar(momento):
    # Primero la suscripción: en solo lectura (013) los borrados se rechazarían.
    sql(f"""update public.suscripciones set plan_codigo = '{sus_demo['plan_codigo']}', ciclo = '{sus_demo['ciclo']}',
              inicio_el = {lit(sus_demo['inicio_el'])}, vence_el = {lit(sus_demo['vence_el'])},
              cancelada_en = {lit(sus_demo['cancelada_en'])} where liga_id = '{DEMO}';
            delete from public.miembros_liga where liga_id = '{DEMO}' and usuario_id = '{ids['consulta']}';
            delete from public.jugadores where liga_id = '{DEMO}' and nombre = '{JUGADOR}';
            delete from public.equipos where liga_id = '{DEMO}' and nombre = '{EQUIPO}';
            delete from public.ligas where id = '{TEMPORAL}' and slug = 'liga-temporal-planes';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)

# --- 1. Catálogo y suscripciones --------------------------------------
s, r = req('GET', '/rest/v1/planes?select=codigo,precio_mensual_dop,precio_anual_dop,max_equipos,max_jugadores,funciones&order=orden')
cat = {p['codigo']: p for p in r} if s == 200 else {}
check('Visitante ve el catálogo de 4 planes', list(cat) == ['free_trial', 'basico', 'liga', 'liga_pro'])
check('Precios del catálogo: 0 / 1,000 / 1,700 / 2,500 al mes (020)',
      [float(cat[c]['precio_mensual_dop']) for c in cat] == [0, 1000, 1700, 2500])
check('Precios anuales con 20 % de descuento: 9,600 / 16,320 / 24,000 (020)',
      [float(cat[c]['precio_anual_dop']) for c in ['basico', 'liga', 'liga_pro']] == [9600, 16320, 24000])
check('Límites de equipos y jugadores: 4/40 · 6/72 · 10/120 · ilimitados (020)',
      [(cat[c]['max_equipos'], cat[c]['max_jugadores']) for c in cat] == [(4, 40), (6, 72), (10, 120), (None, None)])
check('Free Trial: PDF básico sí, Instagram no (Decisión 1)',
      'pdf_basico' in cat['free_trial']['funciones'] and 'instagram' not in cat['free_trial']['funciones'])
check('Liga Pro: equipos y jugadores ilimitados', cat['liga_pro']['max_equipos'] is None and cat['liga_pro']['max_jugadores'] is None)
sin = sql('select count(*) as n from public.ligas l where not exists (select 1 from public.suscripciones s where s.liga_id = l.id)')[0]['n']
check('Cada liga tiene suscripción', sin == 0)
lib = sql(f"select plan_codigo, ciclo, vence_el from public.suscripciones where liga_id = '{LIB}'")[0]
check('LIBAVIME: Liga Pro de cortesía sin vencimiento (Decisión 6)', lib == {'plan_codigo': 'liga_pro', 'ciclo': 'cortesia', 'vence_el': None})
sql(f"insert into public.ligas (id, slug, nombre, estado) values ('{TEMPORAL}', 'liga-temporal-planes', 'Liga Temporal Planes', 'pendiente')")
nueva = sql(f"select plan_codigo, ciclo, vence_el - inicio_el as dias from public.suscripciones where liga_id = '{TEMPORAL}'")
check('Una liga nueva nace con Free Trial de 30 días', nueva and nueva[0] == {'plan_codigo': 'free_trial', 'ciclo': 'prueba', 'dias': 30})

# --- 2. Permisos ------------------------------------------------------
s, r = rpc('resumen_plan', {'p_liga': DEMO}, tok['admin_demo'])
check('Admin demo ve el resumen de su plan', s == 200 and r['plan']['codigo'] == sus_demo['plan_codigo'] and 'consumo' in r)
s, r = rpc('resumen_plan', {'p_liga': LIB}, tok['admin_demo'])
check('Admin demo NO ve el plan de LIBAVIME', s >= 400)
s, r = rpc('resumen_plan', {'p_liga': DEMO})
check('Visitante NO ve el resumen de un plan (P19)', s >= 400)
for f, a in [('consumo_liga', {'p_liga': DEMO}), ('resumen_plataforma', {}), ('estado_suscripcion', {'p_liga': DEMO}), ('plan_de_liga', {'p_liga': DEMO})]:
    s, r = rpc(f, a)
    check(f'Visitante NO puede llamar a {f} (P19)', s >= 400)
s, r = rpc('resumen_plataforma', {}, tok['admin_demo'])
check('Admin de liga NO puede llamar a resumen_plataforma', s >= 400)
s, r = rpc('consumo_liga', {'p_liga': DEMO}, tok['admin_demo'])
check('consumo_liga no se llama directo (solo vía resumen_plan)', s >= 400)
s, r = req('GET', f'/rest/v1/suscripciones?select=liga_id&liga_id=eq.{LIB}', None, tok['admin_demo'])
check('Admin demo NO ve la suscripción de LIBAVIME', s == 200 and r == [])
s, r = req('PATCH', f'/rest/v1/suscripciones?liga_id=eq.{DEMO}', {'vence_el': '2099-12-31'}, tok['admin_demo'])
vence = sql(f"select vence_el from public.suscripciones where liga_id = '{DEMO}'")[0]['vence_el']
check('Admin demo NO puede alargar su propia suscripción', vence == sus_demo['vence_el'])
s, r = req('GET', '/rest/v1/plataforma_configuracion?select=clave', None, tok['admin_demo'])
check('Admin de liga NO lee la configuración de la plataforma', s == 200 and r == [])
s, r = rpc('datos_pago', {}, tok['admin_demo'])
check('Admin de liga sí lee los datos de pago', s == 200 and isinstance(r, dict) and 'cuentas' in r)
s, r = rpc('datos_pago', {})
check('Visitante NO lee los datos de pago', s >= 400 or r is None)
s, r = req('POST', '/rest/v1/auditoria', {'accion': 'falsa'}, tok['admin_demo'])
check('Nadie escribe en la auditoría desde el navegador', s >= 400)
s, r = req('POST', '/rest/v1/solicitudes_liga', {'nombre_liga': 'X', 'contacto_nombre': 'X', 'contacto_correo': 'x@pruebas.quinteto.invalid', 'plan_deseado': 'gratis_para_siempre'})
check('plan_deseado solo admite los 4 planes', s >= 400)

# --- 3. Consumo (Decisiones 2 y 9) ------------------------------------
def consumo():
    s, r = rpc('resumen_plan', {'p_liga': DEMO}, tok['admin_demo']); return r['consumo']
c0 = consumo()
sql(f"insert into public.miembros_liga (liga_id, usuario_id, rol, puede_planilla) values ('{DEMO}', '{ids['consulta']}', 'Consulta', false)")
c1 = consumo()
s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': CORREO_CONSULTA, 'password': pw_c})
s, r = rpc('datos_pago', {}, r['access_token'])
check('Un miembro que no administra ninguna liga NO lee los datos de pago', s == 200 and r is None)
check('Un miembro de Consulta no ocupa cupo (P23)', c1['administradores'] == c0['administradores'] and c1['anotadores'] == c0['anotadores'] and c1['consulta'] == c0['consulta'] + 1)
sql(f"insert into public.equipos (nombre, slug, liga_id) values ('{EQUIPO}', 'equipo-planes', '{DEMO}')")
sql(f"insert into public.jugadores (nombre, slug, equipo, liga_id) values ('{JUGADOR}', 'jugador-planes', '{EQUIPO}', '{DEMO}')")
c2 = consumo()
check('Equipo y jugador nuevos cuentan como activos', c2['equipos'] == c1['equipos'] + 1 and c2['jugadores'] == c1['jugadores'] + 1)
s, r = req('PATCH', f"/rest/v1/jugadores?liga_id=eq.{DEMO}&nombre=eq.{urllib.parse.quote(JUGADOR)}", {'activo': False}, tok['admin_demo'])
c3 = consumo()
check('Desactivar un jugador libera su cupo (P27)', s == 200 and len(r) == 1 and c3['jugadores'] == c1['jugadores'])
s, r = req('GET', f"/rest/v1/jugadores?select=nombre&liga_id=eq.{DEMO}&nombre=eq.{urllib.parse.quote(JUGADOR)}")
check('El jugador inactivo se conserva (no se borra)', s == 200 and len(r) == 1)

# --- 4. Estados calculados --------------------------------------------
def estado(ciclo, vence, cancelada=False):
    v = 'null' if vence is None else f'public.hoy_rd() + {vence}'
    sql(f"update public.suscripciones set ciclo = '{ciclo}', vence_el = {v}, cancelada_en = {'now()' if cancelada else 'null'} where liga_id = '{DEMO}'")
    s, r = rpc('resumen_plan', {'p_liga': DEMO}, tok['admin_demo']); return r['estado']
check('Prueba vigente → "prueba"', estado('prueba', 5) == 'prueba')
check('Día de vencimiento → sigue activa (P11)', estado('mensual', 0) == 'activa')
check('Vencida hace 7 días → "gracia" (P12)', estado('mensual', -7) == 'gracia')
check('Vencida hace 8 días → "solo_lectura" (P13, cálculo)', estado('mensual', -8) == 'solo_lectura')
check('Prueba vencida hace 3 días → "gracia" (Decisión 5)', estado('prueba', -3) == 'gracia')
check('Cancelada, día siguiente al vencimiento → solo lectura sin gracia (P28, cálculo)', estado('mensual', -1, True) == 'solo_lectura')
check('Cortesía → "cortesia"', estado('cortesia', None) == 'cortesia')
# Desde la 013 (Fase C) el estado "solo_lectura" bloquea la escritura.
estado('mensual', -30)
s, r = req('PATCH', f"/rest/v1/equipos?liga_id=eq.{DEMO}&nombre=eq.{urllib.parse.quote(EQUIPO)}", {'color': '#0f766e'}, tok['admin_demo'])
check('Con el plan vencido (solo lectura) ya no se puede escribir (013)', s >= 400 and 'SOLO_LECTURA' in str(r))

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
