# Pruebas de la migración 014 (cobros manuales, Fase D). SOLO para el
# proyecto de PRUEBAS.
# Uso: python3 -I supabase/pruebas/pagos.py
#      (con el sitio en http://localhost:3931 contra PRUEBAS se prueban
#       además las APIs: G1, G2, G3 y los enlaces firmados)
#
# Cubre: G1-G16 (G15 en su parte de base: monto final guardado y auditado).
# Decisión 12 = B: en solo lectura el periodo empieza el día de confirmación.
#
# Crea una liga temporal (liga-temporal-pagos) con admin_demo de
# administrador y planilla_demo de anotador, y la borra al final (la
# auditoría es inmutable y sus filas se quedan). Cambia las contraseñas de
# admin_demo, admin_lib, planilla_demo y plataforma.
import atexit, datetime, json, os, secrets, sys, urllib.parse, urllib.request, urllib.error, uuid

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
SITIO = 'http://localhost:3931'
LIB = '00000000-0000-0000-0000-00000000a001'
TP = '00000000-0000-0000-0000-0000000d3e97'
SLUG = 'liga-temporal-pagos'
S = {'Authorization': 'Bearer ' + SEC}

def req(method, path, body=None, token=None, key=PUB, extra=None, raw=None, tipo='application/json', base=None):
    h = {'apikey': key, 'Content-Type': tipo, 'Prefer': 'return=representation'}
    if token: h['Authorization'] = 'Bearer ' + token
    if extra: h.update(extra)
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    r = urllib.request.Request((base or URL) + path, data=data, headers=h, method=method)
    try:
        resp = urllib.request.urlopen(r, timeout=60); t = resp.read().decode(errors='replace')
        try: return resp.status, (json.loads(t) if t else None)
        except ValueError: return resp.status, t
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode(errors='replace')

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
ids, tok, claves = {}, {}, {}
for nombre in ['admin_demo', 'admin_lib', 'planilla_demo', 'plataforma']:
    correo = f'{nombre}@pruebas.quinteto.invalid'; pw = secrets.token_urlsafe(18)
    fila = sql(f"select id from auth.users where email = '{correo}'")
    if not fila: sys.exit(f'DETENIDO: falta {correo} (la crea aislamiento.py)')
    ids[nombre] = fila[0]['id']; claves[nombre] = pw
    req('PUT', f"/auth/v1/admin/users/{ids[nombre]}", {'password': pw}, key=SEC, extra=S)
    s, r = req('POST', '/auth/v1/token?grant_type=password', {'email': correo, 'password': pw}); tok[nombre] = r['access_token']
A, P = tok['admin_demo'], tok['plataforma']

def borrar_comprobantes():
    s, r = req('POST', '/storage/v1/object/list/comprobantes', {'prefix': TP, 'limit': 100}, key=SEC, extra=S)
    rutas = [f"{TP}/{o['name']}" for o in r] if s == 200 and isinstance(r, list) else []
    if rutas:
        req('DELETE', '/storage/v1/object/comprobantes', {'prefixes': rutas}, key=SEC, extra=S)

def limpiar(momento):
    borrar_comprobantes()
    sql(f"""update public.suscripciones set plan_codigo = 'free_trial', ciclo = 'prueba', vence_el = public.hoy_rd() + 30,
              cancelada_en = null where liga_id = '{TP}';
            delete from public.pagos where liga_id = '{TP}';
            delete from public.jugadores where liga_id = '{TP}';
            delete from public.equipos where liga_id = '{TP}';
            delete from public.ligas where id = '{TP}' and slug = '{SLUG}';""")
    print(f'— Limpieza ({momento}) hecha')

def _final():
    try: limpiar('final')
    except Exception as e: print('DETENIDO (final): la limpieza falló:', e, flush=True); os._exit(1)

limpiar('inicio')
atexit.register(_final)
sql(f"""insert into public.ligas (id, slug, nombre, estado) values ('{TP}', '{SLUG}', 'Liga Temporal Pagos', 'activa');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TP}', '{ids['admin_demo']}', 'Administrador');
        insert into public.miembros_liga (liga_id, usuario_id, rol) values ('{TP}', '{ids['planilla_demo']}', 'Planilla');
        insert into public.equipos (nombre, slug, liga_id) values ('Equipo Pagos', 'equipo-pagos', '{TP}');""")
t0 = sql("select now()::text as t")[0]['t']
HOY = sql("select public.hoy_rd()::text as d")[0]['d']
def mas(dias): return (datetime.date.fromisoformat(HOY) + datetime.timedelta(days=dias)).isoformat()
def sus(): return sql(f"select plan_codigo, ciclo, inicio_el::text, vence_el::text, cancelada_en from public.suscripciones where liga_id = '{TP}'")[0]
def poner(plan, ciclo, vence):
    sql(f"update public.suscripciones set plan_codigo = '{plan}', ciclo = '{ciclo}', vence_el = {vence}, cancelada_en = null where liga_id = '{TP}'")
def nuevo_pago(plan='basico', ciclo='mensual', monto=1000, fecha=None, extra=None):
    cuerpo = {'liga_id': TP, 'plan_codigo': plan, 'ciclo': ciclo, 'monto_dop': monto, 'monto_esperado_dop': 0,
              'metodo': 'transferencia', 'referencia': 'REF-PRUEBA', 'fecha_comprobante': fecha or HOY}
    if extra: cuerpo.update(extra)
    return req('POST', '/rest/v1/pagos', cuerpo, key=SEC, extra=S)  # como la API, con llave de servicio
def un_mes(desde, meses=1):
    return sql(f"select ('{desde}'::date + interval '{meses} months')::date::text as d")[0]['d']
def escribe():
    s, r = req('PATCH', f'/rest/v1/equipos?liga_id=eq.{TP}&slug=eq.equipo-pagos', {'nombre': 'Equipo Pagos'}, A)
    return s == 200 and isinstance(r, list) and len(r) == 1

# --- 1. Registro y validaciones (base) --------------------------------
s, r = nuevo_pago(monto=999, extra={'estado': 'confirmado', 'monto_esperado_dop': 1})
p1 = r[0] if s == 201 else {}
check('Un pago nace pendiente y la base fija el monto esperado (1,000)', p1.get('estado') == 'pendiente' and float(p1.get('monto_esperado_dop', 0)) == 1000, r)
s, r = nuevo_pago(plan='free_trial')
check('No se paga Free Trial', s >= 400 and 'PAGO_PLAN_NO_VALIDO' in str(r), r)
s, r = nuevo_pago(fecha=mas(1))
check('Fecha del comprobante futura: rechazada (G16)', s >= 400 and 'PAGO_FECHA_FUTURA' in str(r), r)
s, r = nuevo_pago(plan='liga', ciclo='anual', monto=16320)
p_anual = r[0] if s == 201 else {}
check('Pago anual de Liga: monto esperado 16,320 (G10, catálogo 020)', float(p_anual.get('monto_esperado_dop', 0)) == 16320, r)
s, r = nuevo_pago()
s, r = nuevo_pago()
check('Cuarto pago pendiente de la misma liga: rechazado (G12)', s >= 400 and 'PAGO_MAXIMO_PENDIENTES' in str(r), r)
s, r = req('POST', '/rest/v1/pagos', {'liga_id': TP, 'plan_codigo': 'basico', 'ciclo': 'mensual', 'monto_dop': 1, 'monto_esperado_dop': 0, 'metodo': 'otro', 'fecha_comprobante': HOY}, A)
check('El navegador no inserta pagos directamente (solo la API)', s >= 400, r)

# --- 2. Permisos (G4, G9) ---------------------------------------------
s, r = req('GET', f'/rest/v1/pagos?select=id&liga_id=eq.{TP}', None, A)
check('El admin de la liga ve sus pagos', s == 200 and len(r) == 3, r)
s, r = req('GET', f'/rest/v1/pagos?select=id&liga_id=eq.{TP}', None, tok['admin_lib'])
check('Admin de otra liga NO ve los pagos (G4)', s == 200 and r == [], r)
s, r = req('GET', f'/rest/v1/pagos?select=id&liga_id=eq.{TP}', None, tok['planilla_demo'])
check('El anotador NO ve los pagos', s == 200 and r == [], r)
s, r = req('GET', f'/rest/v1/pagos?select=id&liga_id=eq.{TP}')
check('Un visitante NO ve los pagos', (s == 200 and r == []) or s >= 400, r)
s, r = rpc('confirmar_pago', {'p_pago': p1['id']}, A)
estado_p1 = sql(f"select estado from public.pagos where id = '{p1['id']}'")[0]['estado']
check('El admin de la liga NO puede confirmar su pago (G9)', s >= 400 and estado_p1 == 'pendiente', r)
for f, a in [('rechazar_pago', {'p_pago': p1['id'], 'p_motivo': 'x'}), ('ajustar_suscripcion', {'p_liga': TP, 'p_plan': 'liga_pro', 'p_ciclo': 'cortesia', 'p_inicio': HOY, 'p_vence': None, 'p_motivo': 'x'}),
             ('cancelar_suscripcion', {'p_liga': TP, 'p_cancelar': True, 'p_motivo': 'x'})]:
    s, r = rpc(f, a, A)
    check(f'El admin de la liga NO puede llamar a {f}', s >= 400, r)
s, r = req('PATCH', f"/rest/v1/pagos?id=eq.{p1['id']}", {'estado': 'confirmado'}, A)
check('El admin de la liga NO cambia el estado de un pago', sql(f"select estado from public.pagos where id = '{p1['id']}'")[0]['estado'] == 'pendiente', r)

# --- 3. Confirmación en solo lectura (G7, Decisión 12 = B) ------------
poner('free_trial', 'prueba', 'public.hoy_rd() - 20')
check('Preparación: la liga está en solo lectura y no escribe', not escribe())
s, r = rpc('confirmar_pago', {'p_pago': p1['id'], 'p_fecha_pago_validada': mas(1)}, P)
check('Fecha validada futura: rechazada (G16)', s >= 400 and 'PAGO_FECHA_FUTURA' in str(r), r)
s, r = rpc('confirmar_pago', {'p_pago': p1['id'], 'p_monto_final': 999, 'p_fecha_pago_validada': mas(-3), 'p_notas': 'Prueba G7'}, P)
x = sus()
check('Solo lectura: el periodo empieza el día de confirmación (G7, Decisión 12 = B)',
      s == 200 and x['plan_codigo'] == 'basico' and x['ciclo'] == 'mensual' and x['inicio_el'] == HOY and x['vence_el'] == un_mes(HOY), (r, x))
check('…y la liga vuelve a escribir desde la confirmación (G7)', escribe())
g = sql(f"select estado, monto_final_dop::float as m, fecha_pago_validada::text as f, periodo_desde::text as d, periodo_hasta::text as h from public.pagos where id = '{p1['id']}'")[0]
check('El pago guarda monto final, fecha validada y periodo', g == {'estado': 'confirmado', 'm': 999.0, 'f': mas(-3), 'd': HOY, 'h': un_mes(HOY)}, g)
antes = sus()
s, r = rpc('confirmar_pago', {'p_pago': p1['id']}, P)
check('Confirmar dos veces el mismo pago: la segunda falla y las fechas no cambian (G8)', s >= 400 and 'PAGO_NO_PENDIENTE' in str(r) and sus() == antes, r)

# --- 4. Renovación en gracia (G6) -------------------------------------
poner('basico', 'mensual', 'public.hoy_rd() - 3')
vence_ant = sus()['vence_el']
pendientes = sql(f"select id from public.pagos where liga_id = '{TP}' and estado = 'pendiente' and plan_codigo = 'basico'")
s, r = rpc('confirmar_pago', {'p_pago': pendientes[0]['id']}, P)
x = sus()
check('En gracia: vence_el = anterior + 1 mes, sin huecos (G6)',
      s == 200 and x['vence_el'] == un_mes(vence_ant) and x['inicio_el'] == mas(-2), (r, x, vence_ant))

# --- 5. Cambio de plan anual (G10, G11) -------------------------------
s, r = rpc('confirmar_pago', {'p_pago': p_anual['id'], 'p_monto_final': 15800, 'p_notas': 'Crédito por días no usados'}, P)
x = sus()
check('Cambio a Liga anual: efectivo al confirmar, +12 meses desde hoy (G10, G11)',
      s == 200 and x['plan_codigo'] == 'liga' and x['ciclo'] == 'anual' and x['inicio_el'] == HOY and x['vence_el'] == un_mes(HOY, 12), (r, x))
s, r = rpc('funciones_liga', {'p_liga': TP})
check('…y el plan nuevo habilita Instagram de inmediato (G11)', s == 200 and 'instagram' in r, r)
aud = sql(f"select despues->'pago'->>'monto_final_dop' as m from public.auditoria where entidad_id = '{p_anual['id']}' and accion = 'confirmar_pago'")
check('Monto final con crédito guardado y auditado (G15, base)', aud and float(aud[0]['m']) == 15800, aud)

# --- 6. Rechazo, anulación y pago directo -----------------------------
s, r = nuevo_pago()
p_r = r[0]
s, r = rpc('rechazar_pago', {'p_pago': p_r['id'], 'p_motivo': ' '}, P)
check('Rechazar sin motivo: no se permite', s >= 400 and 'PAGO_FALTA_MOTIVO' in str(r), r)
s, r = rpc('rechazar_pago', {'p_pago': p_r['id'], 'p_motivo': 'El comprobante no se lee'}, P)
check('Rechazar con motivo: rechazado y avisado en el panel', s == 200 and r['estado'] == 'rechazado'
      and sql(f"select count(*) as n from public.notificaciones where liga_id = '{TP}' and tipo = 'pago_rechazado'")[0]['n'] == 1, r)
antes = sus()
s, r = rpc('anular_pago', {'p_pago': p_r['id'], 'p_motivo': 'x'}, P)
check('Anular un pago que no está confirmado: no se permite', s >= 400 and 'PAGO_NO_CONFIRMADO' in str(r), r)
s, r = rpc('anular_pago', {'p_pago': p1['id'], 'p_motivo': 'Pago duplicado'}, P)
check('Anular un pago confirmado: queda anulado y la suscripción no cambia', s == 200 and r['estado'] == 'anulado' and sus() == antes, r)
s, r = rpc('registrar_pago_directo', {'p_liga': TP, 'p_plan': 'liga_pro', 'p_ciclo': 'mensual', 'p_monto': 2500, 'p_metodo': 'efectivo',
                                      'p_referencia': 'Recibo 1', 'p_fecha_pago': HOY, 'p_notas': 'Pago en mano'}, P)
check('Pago directo de EMMI: nace confirmado y cambia el plan', s == 200 and r['pago']['estado'] == 'confirmado' and sus()['plan_codigo'] == 'liga_pro', r)
n = sql(f"select count(*) as n from public.notificaciones where liga_id = '{TP}' and tipo = 'pago_confirmado'")[0]['n']
check('Cada pago confirmado avisa en el panel una sola vez', n == 4, n)

# --- 7. Suscripción: ajustes y cancelación ----------------------------
s, r = rpc('ajustar_suscripcion', {'p_liga': TP, 'p_plan': 'liga', 'p_ciclo': 'cortesia', 'p_inicio': HOY, 'p_vence': mas(30), 'p_motivo': 'x'}, P)
check('Cortesía con vencimiento: no se permite', s >= 400 and 'SUSCRIPCION_VENCIMIENTO_NO_VALIDO' in str(r), r)
s, r = rpc('ajustar_suscripcion', {'p_liga': TP, 'p_plan': 'liga', 'p_ciclo': 'mensual', 'p_inicio': HOY, 'p_vence': mas(45), 'p_motivo': ''}, P)
check('Ajustar sin motivo: no se permite', s >= 400 and 'SUSCRIPCION_FALTA_MOTIVO' in str(r), r)
s, r = rpc('ajustar_suscripcion', {'p_liga': TP, 'p_plan': 'liga', 'p_ciclo': 'mensual', 'p_inicio': HOY, 'p_vence': mas(45), 'p_motivo': 'Compensación por caída'}, P)
check('EMMI ajusta plan y vencimiento', s == 200 and sus()['vence_el'] == mas(45), r)
s, r = rpc('cancelar_suscripcion', {'p_liga': TP, 'p_cancelar': True, 'p_motivo': 'La liga lo pidió'}, P)
check('EMMI cancela: conserva el plan hasta su vencimiento', s == 200 and sus()['cancelada_en'] is not None and escribe(), r)
s, r = rpc('cancelar_suscripcion', {'p_liga': TP, 'p_cancelar': False, 'p_motivo': 'Se arrepintió'}, P)
check('EMMI quita la cancelación', s == 200 and sus()['cancelada_en'] is None, r)

# --- 8. Auditoría (G13, G14) ------------------------------------------
a = sql(f"""select accion, count(*) as n, bool_and(antes is not null and despues is not null) as completo
            from public.auditoria where liga_id = '{TP}' and ocurrido_en >= '{t0}' group by accion order by accion""")
acciones = {x['accion']: x for x in a}
check('Cada acción de plataforma queda en la auditoría con antes y después (G13)',
      all(k in acciones for k in ['confirmar_pago', 'rechazar_pago', 'anular_pago', 'ajustar_suscripcion', 'cancelar_suscripcion', 'reactivar_suscripcion'])
      and acciones['confirmar_pago']['n'] == 4 and all(x['completo'] for x in a), a)
check('La auditoría guarda quién lo hizo (EMMI)', sql(f"select bool_and(actor_id = '{ids['plataforma']}') as ok from public.auditoria where liga_id = '{TP}' and ocurrido_en >= '{t0}'")[0]['ok'])
e = sql_error(f"update public.auditoria set accion = 'x' where liga_id = '{TP}'")
check('Nadie modifica la auditoría, ni con privilegios de base (G14)', 'AUDITORIA_INMUTABLE' in e, e)
e = sql_error(f"delete from public.auditoria where liga_id = '{TP}'")
check('Nadie borra la auditoría, ni con privilegios de base (G14)', 'AUDITORIA_INMUTABLE' in e, e)

# --- 9. Comprobantes privados (G5) ------------------------------------
b = sql("select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'comprobantes'")
check('Bucket de comprobantes privado, 5 MB, solo JPEG/PNG/WebP/PDF',
      b and b[0]['public'] is False and b[0]['file_size_limit'] == 5242880 and sorted(b[0]['allowed_mime_types']) == ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], b)
ruta = f'{TP}/{uuid.uuid4()}.pdf'
s, _ = req('POST', f'/storage/v1/object/comprobantes/{ruta}', raw=b'%PDF-1.4 prueba', key=SEC, extra=S, tipo='application/pdf')
check('El servidor (llave de servicio) guarda un comprobante', s == 200, s)
s, _ = req('GET', f'/storage/v1/object/public/comprobantes/{ruta}')
check('Enlace público sin firma: no accesible (G5)', s >= 400, s)
s, _ = req('GET', f'/storage/v1/object/authenticated/comprobantes/{ruta}', token=A)
check('Ni el admin de la liga lo lee sin enlace firmado', s >= 400, s)
s, _ = req('POST', f'/storage/v1/object/comprobantes/{TP}/intruso.pdf', raw=b'%PDF-1.4 x', token=A, tipo='application/pdf')
check('El navegador no sube comprobantes directamente', s >= 400, s)
s, r = req('POST', '/storage/v1/object/list/comprobantes', {'prefix': TP}, token=A)
check('El navegador no lista comprobantes', s >= 400 or r == [], r)
s, r = req('POST', f'/storage/v1/object/sign/comprobantes/{ruta}', {'expiresIn': 60}, key=SEC, extra=S)
firmada = (URL + '/storage/v1' + r['signedURL']) if s == 200 and isinstance(r, dict) and 'signedURL' in r else None
s2 = urllib.request.urlopen(firmada, timeout=30).status if firmada else 0
check('Con enlace firmado de 60 s sí se abre', s2 == 200, r)

# --- 10. APIs (si el sitio está levantado): G1, G2, G3 ----------------
def sitio_arriba():
    try: urllib.request.urlopen(SITIO + '/login', timeout=5); return True
    except Exception: return False

if sitio_arriba():
    import http.cookiejar
    def sesion(nombre):
        cj = http.cookiejar.CookieJar(); op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
        r = urllib.request.Request(SITIO + '/api/auth/login', data=json.dumps({'email': f'{nombre}@pruebas.quinteto.invalid', 'password': claves[nombre]}).encode(),
                                   headers={'Content-Type': 'application/json'}, method='POST')
        op.open(r, timeout=30); return op
    def multipart(campos, archivo, nombre_archivo, tipo_archivo):
        lim = uuid.uuid4().hex; partes = []
        for k, v in campos.items():
            partes.append(f'--{lim}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        partes.append(f'--{lim}\r\nContent-Disposition: form-data; name="archivo"; filename="{nombre_archivo}"\r\nContent-Type: {tipo_archivo}\r\n\r\n'.encode() + archivo + b'\r\n')
        partes.append(f'--{lim}--\r\n'.encode())
        return b''.join(partes), f'multipart/form-data; boundary={lim}'
    def post_pago(op, archivo, nombre_archivo, tipo_archivo):
        cuerpo, ct = multipart({'liga': SLUG, 'plan_codigo': 'basico', 'ciclo': 'mensual', 'monto_dop': '1000', 'metodo': 'transferencia',
                                'referencia': 'API-1', 'fecha_comprobante': HOY}, archivo, nombre_archivo, tipo_archivo)
        r = urllib.request.Request(SITIO + '/api/pagos', data=cuerpo, headers={'Content-Type': ct}, method='POST')
        try:
            resp = op.open(r, timeout=60); return resp.status, json.loads(resp.read().decode())
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode(errors='replace')
    sql(f"delete from public.pagos where liga_id = '{TP}' and estado = 'pendiente'")
    png = b'\x89PNG\r\n\x1a\n' + b'\x00' * 64
    op_admin = sesion('admin_demo')
    s, r = post_pago(op_admin, png, 'comprobante.png', 'image/png')
    pago_api = r.get('pago', r) if isinstance(r, dict) else {}
    ruta_api = sql(f"select comprobante_ruta from public.pagos where liga_id = '{TP}' and referencia = 'API-1'")
    check('Admin registra pago con comprobante válido: pendiente y archivo en bucket privado (G1)',
          s == 201 and ruta_api and (ruta_api[0]['comprobante_ruta'] or '').startswith(f'{TP}/'), (s, r))
    s, r = post_pago(op_admin, b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'comprobante.png', 'image/png')
    check('Comprobante SVG disfrazado de PNG: rechazado (G2)', s == 400, (s, r))
    s, r = post_pago(op_admin, b'<html><body>hola</body></html>', 'comprobante.pdf', 'application/pdf')
    check('Comprobante HTML disfrazado de PDF: rechazado (G2)', s == 400, (s, r))
    s, r = post_pago(sesion('planilla_demo'), png, 'comprobante.png', 'image/png')
    check('El anotador NO registra pagos (G3)', s == 403, (s, r))
    id_api = sql(f"select id from public.pagos where liga_id = '{TP}' and referencia = 'API-1'")
    if id_api:
        try:
            resp = op_admin.open(f"{SITIO}/api/pagos?liga={SLUG}&comprobante={id_api[0]['id']}", timeout=30); d = json.loads(resp.read().decode())
            ok = urllib.request.urlopen(d['url'], timeout=30).status == 200
        except Exception as e:
            ok, d = False, e
        check('El admin de la liga abre su comprobante con enlace firmado', ok, d)
        try:
            resp = sesion('admin_lib').open(f"{SITIO}/api/pagos?liga={SLUG}&comprobante={id_api[0]['id']}", timeout=30); s = resp.status
        except urllib.error.HTTPError as e:
            s = e.code
        check('Admin de otra liga NO obtiene el comprobante (G4)', s in (401, 403, 404), s)
else:
    print('⚠️  APIs NO probadas (G1, G2, G3): el sitio no está en', SITIO)

print(f'\nResultado: {sum(res)}/{len(res)} pruebas superadas')
sys.exit(0 if res and all(res) else 1)
