# Pruebas de la migración 016 (avisos en el panel y WhatsApp, Fase F). SOLO
# para el proyecto de PRUEBAS.
# Uso: python3 -I supabase/pruebas/avisos.py
#
# Cubre P29: avisos de prueba por terminar, vencimiento y pagos; no se
# repiten una vez leídos (único por liga, tipo y periodo); vencimientos de la
# semana para EMMI con su marca de WhatsApp enviado; permisos.
#
# Crea una liga temporal (liga-temporal-avisos) con una solicitud de
# contacto y la borra al final (la auditoría se queda). Cambia las
# contraseñas de admin_demo, admin_lib y plataforma.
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
TA = '00000000-0000-0000-0000-0000000d3e95'
SLUG = 'liga-temporal-avisos'
CORREO_SOL = 'contacto_avisos@pruebas.quinteto.invalid'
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

def rpc(nombre, args, token=None):
    return req('POST', f'/rest/v1/rpc/{nombre}', args, token)

ids, tok = {}, {}
for nombre in ['admin_demo', 'admin_lib', 'plataforma']:
    correo = f'{nombre}@pruebas.quinteto.invalid'; pw = secrets.token_urlsafe(18)
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crea aislamiento.py)')
    ids[nombre] = fila[0]['id']
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra=S)
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
A, P = tok['admin_demo'], tok['plataforma']

def limpiar(momento):
    sql(f"""delete from public.solicitudes_liga where contacto_correo = '{CORREO_SOL}';
            delete from public.pagos where liga_id = '{TA}';
            delete from public.ligas where id = '{TA}' and slug = '{SLUG}';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)
sql(f"""insert into public.ligas (id, slug, nombre, estado) values ('{TA}', '{SLUG}', 'Liga Temporal Avisos', 'activa');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TA}', '{ids['admin_demo']}', 'Administrador');
        insert into public.solicitudes_liga (nombre_liga, contacto_nombre, contacto_correo, contacto_telefono, estado, liga_id)
          values ('Liga Temporal Avisos', 'Ana Contacto', '{CORREO_SOL}', '809-555-0101', 'aprobada', '{TA}');""")

def sus(ciclo, vence, plan='free_trial', cancelada=False):
    sql(f"update public.suscripciones set plan_codigo = '{plan}', ciclo = '{ciclo}', vence_el = public.hoy_rd() + {vence}, "
        f"cancelada_en = {'now()' if cancelada else 'null'} where liga_id = '{TA}'")
def avisos():
    s, r = rpc('avisos_liga', {'p_liga': TA}, A)
    return {(x['tipo'], x['clave']): x for x in r} if s == 200 else {'error': r}
def leer(tipo, clave):
    return rpc('marcar_aviso_leido', {'p_liga': TA, 'p_tipo': tipo, 'p_clave': clave}, A)

# --- 1. Prueba por terminar -------------------------------------------
sus('prueba', 20)
check('Prueba a 20 días: sin avisos', avisos() == {})
sus('prueba', 5)
a = avisos(); k = [x for x in a if x[0] == 'prueba_7']
check('Prueba a 5 días: aviso "prueba_7" (P29)', len(a) == 1 and k and a[k[0]]['datos']['faltan'] == 5, a)
s, r = leer('prueba_7', k[0][1]) if k else (0, None)
check('Marcarlo como leído…', s in (200, 204), r)
check('…y no se repite (P29)', avisos() == {})
s, r = leer('prueba_7', k[0][1]) if k else (0, None)
n = sql(f"select count(*) as n from public.notificaciones where liga_id = '{TA}' and tipo = 'prueba_7'")[0]['n']
check('Marcarlo dos veces no duplica (único por liga, tipo y periodo)', s in (200, 204) and n == 1, (s, r, n))
sus('prueba', 1)
a = avisos()
check('A 1 día sale el aviso "prueba_1" aunque el de 7 días se leyó', list(x[0] for x in a) == ['prueba_1'], a)
leer('prueba_1', list(a)[0][1] if a else 'x')

# --- 2. Plan pagado ---------------------------------------------------
sus('mensual', 3, plan='basico', cancelada=True)
a = avisos(); k = [x for x in a if x[0] == 'vence_7']
check('Plan pagado a 3 días: aviso "vence_7" y marca de cancelada', k and a[k[0]]['datos']['cancelada'] is True and a[k[0]]['datos']['plan'] == 'basico', a)
sus('mensual', 0, plan='basico')
a = avisos()
check('El día del vencimiento: aviso "vence_1"', [x[0] for x in a] == ['vence_1'], a)
sus('mensual', -3, plan='basico')
check('En gracia no hay avisos descartables (va el aviso fijo del panel)', avisos() == {})
sus('mensual', -20, plan='basico')
check('En solo lectura tampoco (aviso fijo)', avisos() == {})

# --- 3. Pagos ---------------------------------------------------------
sus('prueba', 20)
s, r = req('POST', '/rest/v1/pagos', {'liga_id': TA, 'plan_codigo': 'basico', 'ciclo': 'mensual', 'monto_dop': 1000, 'monto_esperado_dop': 0,
                                       'metodo': 'transferencia', 'fecha_comprobante': sql("select public.hoy_rd()::text as d")[0]['d']}, key=SEC, extra=S)
pago = r[0]['id'] if s == 201 else None
s, r = rpc('confirmar_pago', {'p_pago': pago}, P)
a = avisos(); k = [x for x in a if x[0] == 'pago_confirmado']
check('Pago confirmado: aviso con el periodo (P29)', k and a[k[0]]['datos']['periodo_hasta'] is not None, a)
leer('pago_confirmado', pago)
check('…y al leerlo desaparece', not [x for x in avisos() if x[0] == 'pago_confirmado'])

# --- 4. Permisos ------------------------------------------------------
s, r = rpc('avisos_liga', {'p_liga': TA}, tok['admin_lib'])
check('Admin de otra liga NO ve los avisos', s >= 400, r)
s, r = rpc('avisos_liga', {'p_liga': TA})
check('Un visitante NO ve los avisos', s >= 400, r)
s, r = rpc('marcar_aviso_leido', {'p_liga': TA, 'p_tipo': 'vence_7', 'p_clave': 'x'}, tok['admin_lib'])
check('Admin de otra liga NO marca avisos', s >= 400, r)
s, r = leer('cualquier_cosa', 'x')
check('Solo se marcan tipos de aviso válidos', s >= 400 and 'AVISO_NO_VALIDO' in str(r), r)
s, r = req('POST', '/rest/v1/notificaciones', {'liga_id': TA, 'tipo': 'vence_7', 'clave_periodo': 'x'}, A)
check('Nadie inserta notificaciones directamente', s >= 400, r)

# --- 5. Vencimientos de la semana (EMMI) ------------------------------
sus('mensual', 4, plan='liga')
s, r = rpc('vencimientos_semana', {}, P)
fila = [x for x in r if x['liga_id'] == TA] if s == 200 else []
check('EMMI ve la liga que vence esta semana con su contacto',
      fila and fila[0]['contacto_telefono'] == '809-555-0101' and fila[0]['estado'] == 'activa' and fila[0]['whatsapp_enviado'] is False, r)
check('LIBAVIME (cortesía) no aparece en vencimientos', s == 200 and not [x for x in r if x['liga_id'] == LIB])
clave = fila[0]['vence_el'] if fila else 'x'
s, r = rpc('marcar_whatsapp_enviado', {'p_liga': TA, 'p_clave': clave}, P)
s2, r2 = rpc('marcar_whatsapp_enviado', {'p_liga': TA, 'p_clave': clave}, P)
s, r = rpc('vencimientos_semana', {}, P)
fila = [x for x in r if x['liga_id'] == TA] if s == 200 else []
check('Marcar WhatsApp enviado (dos veces sin error) queda registrado', s2 in (200, 204) and fila and fila[0]['whatsapp_enviado'] is True, (r2, fila))
s, r = rpc('vencimientos_semana', {}, A)
check('Un admin de liga NO ve los vencimientos de la plataforma', s >= 400, r)
s, r = rpc('marcar_whatsapp_enviado', {'p_liga': TA, 'p_clave': clave}, A)
check('Un admin de liga NO marca WhatsApp enviados', s >= 400, r)
sus('mensual', -10, plan='liga')
s, r = rpc('vencimientos_semana', {}, P)
fila = [x for x in r if x['liga_id'] == TA] if s == 200 else []
check('Una liga en solo lectura reciente sigue en la lista, con su estado', fila and fila[0]['estado'] == 'solo_lectura', r)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
