# Pruebas de la migración 021 (tesorería multi-liga). SOLO para el proyecto
# de PRUEBAS.
# Uso: python3 -I supabase/pruebas/tesoreria.py
#
# Cubre: reparto de permisos por rol (Administrador, Tesorero, Asistencia),
# aislamiento entre ligas, coherencia de referencias, función de Liga Pro,
# solo lectura por vencimiento, vía heredada de LIBAVIME (admin_usuarios y
# liga_id por defecto) y que los roles nuevos no consumen cupo.
#
# Crea una liga temporal (liga-temporal-tesoreria) en Liga Pro y la borra al
# final; crea y borra una cuenta de prueba en LIBAVIME. Cambia las
# contraseñas de admin_demo, admin_lib, planilla_demo, entrenador_pruebas,
# consulta_planes, legado y plataforma.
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
LIB = '00000000-0000-0000-0000-00000000a001'
TT = '00000000-0000-0000-0000-0000000d3e93'
SLUG = 'liga-temporal-tesoreria'
CUENTA_LIB = 'Cuenta prueba tesorería'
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
for nombre in ['admin_demo', 'admin_lib', 'planilla_demo', 'entrenador_pruebas', 'consulta_planes', 'legado', 'plataforma']:
    correo = f'{nombre}@pruebas.quinteto.invalid'
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crean las otras suites)')
    ids[nombre] = fila[0]['id']; pw = secrets.token_urlsafe(18)
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra=S)
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
ADM, TES, ASI, CON, OTRA = tok['admin_demo'], tok['planilla_demo'], tok['entrenador_pruebas'], tok['consulta_planes'], tok['admin_lib']

def limpiar(momento):
    sql(f"""delete from public.admin_cuentas where liga_id = '{LIB}' and nombre = '{CUENTA_LIB}';
            update public.suscripciones set plan_codigo = 'liga_pro', ciclo = 'mensual', vence_el = public.hoy_rd() + 30 where liga_id = '{TT}';
            delete from public.admin_asistencias where liga_id = '{TT}';
            delete from public.admin_pagos where liga_id = '{TT}';
            delete from public.admin_cuotas where liga_id = '{TT}';
            delete from public.admin_ingresos where liga_id = '{TT}';
            delete from public.admin_egresos where liga_id = '{TT}';
            delete from public.admin_actividades where liga_id = '{TT}';
            delete from public.admin_integrantes where liga_id = '{TT}';
            delete from public.admin_temporadas where liga_id = '{TT}';
            delete from public.ligas where id = '{TT}' and slug = '{SLUG}';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)
sql(f"""insert into public.ligas (id, slug, nombre, estado) values ('{TT}', '{SLUG}', 'Liga Temporal Tesorería', 'activa');
        update public.suscripciones set plan_codigo = 'liga_pro', ciclo = 'mensual', vence_el = public.hoy_rd() + 30 where liga_id = '{TT}';
        insert into public.miembros_liga (liga_id, usuario_id, rol) values
          ('{TT}', '{ids['admin_demo']}', 'Administrador'),
          ('{TT}', '{ids['planilla_demo']}', 'Tesorero'),
          ('{TT}', '{ids['entrenador_pruebas']}', 'Asistencia'),
          ('{TT}', '{ids['consulta_planes']}', 'Consulta');
        insert into public.admin_temporadas (nombre, liga_id, activa) values ('Temporada Tesorería', '{TT}', true);""")
TEMP = sql(f"select id from public.admin_temporadas where liga_id = '{TT}'")[0]['id']

def crear(tabla, datos, token):
    s, r = req('POST', f'/rest/v1/{tabla}', {'liga_id': TT, **datos}, token)
    return s, (r[0] if s == 201 and isinstance(r, list) and r else r)
def ver(tabla, token, liga=TT):
    s, r = req('GET', f'/rest/v1/{tabla}?select=id&liga_id=eq.{liga}', None, token)
    return len(r) if s == 200 and isinstance(r, list) else r

# --- 1. Administrador de la liga: todo --------------------------------
s, cuenta = crear('admin_cuentas', {'nombre': 'Caja', 'tipo': 'Efectivo', 'saldo_inicial': 0, 'activa': True}, ADM)
s2, categoria = crear('admin_categorias', {'nombre': 'Cuotas', 'tipo': 'Ingreso', 'activa': True}, ADM)
s3, integrante = crear('admin_integrantes', {'nombre': 'Integrante', 'apellido': 'Prueba', 'tipo': 'Jugador', 'estado': 'Activo'}, ADM)
check('Administrador crea cuenta, categoría e integrante', (s, s2, s3) == (201, 201, 201), (s3, integrante))
if s3 != 201: sys.exit('DETENIDO: no se pudo crear el integrante')
s, cuota = crear('admin_cuotas', {'temporada_id': TEMP, 'integrante_id': integrante['id'], 'nombre': 'Inscripción', 'monto': 1500, 'estado': 'Pendiente'}, ADM)
s2, pago = crear('admin_pagos', {'cuota_id': cuota['id'] if s == 201 else 0, 'cuenta_id': cuenta['id'], 'fecha': '2026-12-09', 'monto': 1500}, ADM)
check('Administrador crea cuota y pago', (s, s2) == (201, 201), (cuota, pago))
s, act = crear('admin_actividades', {'temporada_id': TEMP, 'nombre': 'Entreno', 'tipo': 'Jornada', 'fecha': '2026-12-10'}, ADM)
s2, _ = crear('admin_asistencias', {'actividad_id': act['id'] if s == 201 else 0, 'integrante_id': integrante['id'], 'estado': 'Presente'}, ADM)
check('Administrador crea actividad y asistencia', (s, s2) == (201, 201), (act, _))

# --- 2. Tesorero: finanzas sí, operación solo lectura -----------------
s, _ = crear('admin_ingresos', {'temporada_id': TEMP, 'categoria_id': categoria['id'], 'cuenta_id': cuenta['id'], 'fecha': '2026-12-09', 'concepto': 'Donación', 'monto': 500}, TES)
check('Tesorero registra un ingreso', s == 201, _)
s, _ = crear('admin_egresos', {'temporada_id': TEMP, 'cuenta_id': cuenta['id'], 'fecha': '2026-12-09', 'concepto': 'Balones', 'monto': 300}, TES)
check('Tesorero registra un egreso', s == 201, _)
check('Tesorero ve los integrantes (para las cuotas)', ver('admin_integrantes', TES) == 1, ver('admin_integrantes', TES))
s, _ = crear('admin_integrantes', {'nombre': 'Intruso', 'apellido': 'X', 'tipo': 'Jugador', 'estado': 'Activo'}, TES)
check('Tesorero NO crea integrantes', s >= 400, _)

# --- 3. Asistencia: operación sí, finanzas no ---------------------------
s, _ = crear('admin_integrantes', {'nombre': 'Nuevo', 'apellido': 'Integrante', 'tipo': 'Jugador', 'estado': 'Activo'}, ASI)
check('Asistencia crea integrantes', s == 201, _)
check('Asistencia NO ve las cuentas', ver('admin_cuentas', ASI) == 0, ver('admin_cuentas', ASI))
check('Asistencia NO ve los pagos', ver('admin_pagos', ASI) == 0, ver('admin_pagos', ASI))
s, _ = crear('admin_ingresos', {'fecha': '2026-12-09', 'concepto': 'Intruso', 'monto': 1}, ASI)
check('Asistencia NO registra ingresos', s >= 400, _)

# --- 4. Quien no tiene rol de tesorería -------------------------------
check('Un miembro de Consulta de las estadísticas NO ve las finanzas', ver('admin_cuentas', CON) == 0 and ver('admin_pagos', CON) == 0)
check('…ni la operación', ver('admin_integrantes', CON) == 0)
check('El admin de otra liga NO ve la tesorería de esta', ver('admin_cuentas', OTRA) == 0 and ver('admin_integrantes', OTRA) == 0)
s, _ = crear('admin_cuentas', {'nombre': 'Intrusa', 'tipo': 'Banco', 'saldo_inicial': 0, 'activa': True}, OTRA)
check('El admin de otra liga NO escribe en esta tesorería', s >= 400, _)
s, r = req('GET', f'/rest/v1/admin_cuentas?select=id&liga_id=eq.{TT}')
check('Un visitante NO ve nada', s >= 400 or r == [], r)
check('La plataforma (EMMI) sí ve la tesorería', ver('admin_cuentas', tok['plataforma']) == 1)

# --- 5. Coherencia entre ligas ----------------------------------------
sql(f"insert into public.admin_cuentas (nombre, tipo, saldo_inicial, activa, liga_id) values ('{CUENTA_LIB}', 'banco', 0, true, '{LIB}')")
cuenta_lib = sql(f"select id from public.admin_cuentas where liga_id = '{LIB}' and nombre = '{CUENTA_LIB}'")[0]['id']
s, r = crear('admin_ingresos', {'cuenta_id': cuenta_lib, 'fecha': '2026-12-09', 'concepto': 'Cruce', 'monto': 1}, ADM)
check('Un ingreso no puede usar una cuenta de otra liga', s >= 400 and 'TESORERIA_OTRA_LIGA' in str(r), r)
s, r = crear('admin_cuotas', {'temporada_id': sql(f"select id from public.admin_temporadas where liga_id = '{LIB}' limit 1")[0]['id'],
                              'integrante_id': integrante['id'], 'nombre': 'Cruce', 'monto': 1, 'estado': 'Pendiente'}, ADM)
check('Una cuota no puede usar una temporada de otra liga', s >= 400 and 'TESORERIA_OTRA_LIGA' in str(r), r)

# --- 6. LIBAVIME por la vía heredada ----------------------------------
check('Admin heredado de LIBAVIME (admin_usuarios) ve la tesorería de LIBAVIME', ver('admin_cuentas', tok['legado'], LIB) >= 1)
check('…pero no la de otra liga', ver('admin_cuentas', tok['legado']) == 0)
s, r = req('POST', '/rest/v1/admin_categorias', {'nombre': 'Sin liga (app antigua)', 'tipo': 'Egreso', 'activa': True}, tok['legado'])
sin_liga = r[0] if s == 201 else r
check('La app antigua inserta sin liga_id y queda en LIBAVIME', s == 201 and sin_liga.get('liga_id') == LIB, r)
if s == 201: sql(f"delete from public.admin_categorias where id = {sin_liga['id']}")

# --- 7. Roles y cupos -------------------------------------------------
s, r = req('POST', '/rest/v1/rpc/rol_tesoreria', {'p_liga': TT}, TES)
s2, r2 = req('POST', '/rest/v1/rpc/rol_tesoreria', {'p_liga': TT}, ASI)
check('rol_tesoreria devuelve Tesorero y Asistencia', (r, r2) == ('Tesorero', 'Asistencia'), (r, r2))
s, r = req('POST', '/rest/v1/rpc/resumen_plan', {'p_liga': TT}, ADM)
check('Tesorero y Asistencia no ocupan cupo de administradores ni anotadores',
      s == 200 and r['consumo']['administradores'] == 1 and r['consumo']['anotadores'] == 0, r)

# --- 8. Plan y solo lectura -------------------------------------------
sql(f"update public.suscripciones set plan_codigo = 'liga' where liga_id = '{TT}'")
check('Sin Liga Pro, el administrador ya no ve la tesorería', ver('admin_cuentas', ADM) == 0)
s, _ = crear('admin_cuentas', {'nombre': 'Sin plan', 'tipo': 'Banco', 'saldo_inicial': 0, 'activa': True}, ADM)
check('…ni escribe en ella (los datos se conservan)', s >= 400 and sql(f"select count(*) as n from public.admin_cuentas where liga_id = '{TT}'")[0]['n'] == 1, _)
sql(f"update public.suscripciones set plan_codigo = 'liga_pro', vence_el = public.hoy_rd() - 20 where liga_id = '{TT}'")
s, r = crear('admin_cuentas', {'nombre': 'Vencida', 'tipo': 'Banco', 'saldo_inicial': 0, 'activa': True}, ADM)
check('Liga Pro vencida (solo lectura): no se escribe', s >= 400 and 'SOLO_LECTURA' in str(r), r)
check('…pero se sigue viendo', ver('admin_cuentas', ADM) == 1)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
