#!/usr/bin/env python3
"""Copia de seguridad completa de 5Pro Sport y ensayo de restauración.

  python3 -I supabase/respaldo/respaldo.py copiar [dirección con [YOUR-PASSWORD]]
  python3 -I supabase/respaldo/respaldo.py probar <archivo.sparseimage>

`copiar` SOLO LEE Supabase: base de datos (public, cuentas y registro de
archivos) y los archivos de Storage. Todo se escribe dentro de una imagen de
disco cifrada (AES-256). Las contraseñas se piden por teclado: no se muestran,
no se guardan y no pasan como argumentos.
`probar` restaura la copia en un PostgreSQL temporal de este Mac, compara y lo
borra. No se conecta a internet. Instrucciones: LEEME.md.
"""
import concurrent.futures as futuros
import datetime
import getpass
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

PG = pathlib.Path(os.environ.get("RESPALDO_PG", "/opt/homebrew/opt/postgresql@17/bin"))
DESTINO = pathlib.Path(os.environ.get("RESPALDO_DESTINO", str(pathlib.Path.home() / "Respaldos" / "5pro-sport")))
# Solo para las pruebas con datos ficticios: permite un servidor local.
ENSAYO = os.environ.get("RESPALDO_ENSAYO") == "1"
ESENCIALES = ["public", "auth", "storage"]
# Esquemas que crea y mantiene Supabase: no llevan datos de la aplicación.
DE_SUPABASE = {
    "extensions", "graphql", "graphql_public", "realtime", "_realtime", "vault", "pgbouncer", "pgsodium",
    "pgsodium_masks", "supabase_functions", "supabase_migrations", "net", "cron", "_analytics", "information_schema",
}
MB = 1024 * 1024


class Fallo(Exception):
    """Error explicado para quien usa el programa."""


def decir(texto=""):
    print(texto, flush=True)


def sha256(ruta):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(MB), b""):
            h.update(trozo)
    return h.hexdigest()


def ident(nombre):
    return '"' + nombre.replace('"', '""') + '"'


def literal(texto):
    return "'" + texto.replace("'", "''") + "'"


def entorno(**extra):
    limpio = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    limpio.update(LC_ALL="en_US.UTF-8", **extra)
    return limpio


# ---------- Imagen cifrada ----------

def crear_imagen(ruta, clave):
    r = subprocess.run(
        ["hdiutil", "create", "-size", "50g", "-type", "SPARSE", "-encryption", "AES-256", "-stdinpass",
         "-fs", "Case-sensitive APFS", "-volname", "Respaldo5Pro", str(ruta)],
        input=clave.encode(), capture_output=True)
    if r.returncode:
        raise Fallo("No se pudo crear el archivo cifrado: " + r.stderr.decode(errors="replace").strip())
    os.chmod(ruta, 0o600)


def montar(ruta, clave, punto, solo_lectura):
    orden = ["hdiutil", "attach", "-stdinpass", "-nobrowse", "-noautoopen", "-owners", "on", "-mountpoint", str(punto)]
    r = subprocess.run(orden + (["-readonly"] if solo_lectura else []) + [str(ruta)],
                       input=clave.encode(), capture_output=True)
    if r.returncode:
        raise Fallo("No se pudo abrir el archivo cifrado. Revisa la contraseña de la copia.")


def desmontar(punto):
    for intento in range(5):
        r = subprocess.run(["hdiutil", "detach", str(punto)] + (["-force"] if intento > 2 else []), capture_output=True)
        if r.returncode == 0:
            return
        time.sleep(1)
    raise Fallo(f"No se pudo cerrar el archivo cifrado. Expúlsalo desde Finder: {punto}")


# ---------- Conexión ----------

def leer_conexion(texto=None):
    if texto is None:
        decir("En Supabase: Connect → Session pooler. Copia la dirección que empieza por postgresql://")
        decir("Déjala con [YOUR-PASSWORD]: la contraseña se pide después, sin mostrarse.")
        texto = input("Dirección: ").strip()
    m = re.fullmatch(r"postgres(?:ql)?://([^:@/]+)(?::([^@]*))?@([A-Za-z0-9.-]+):(\d+)/([A-Za-z0-9_]+)(?:\?.*)?", texto)
    if not m:
        raise Fallo("Esa dirección no tiene el formato esperado (postgresql://usuario:…@servidor:5432/postgres).")
    usuario, clave, servidor, puerto, base = m.groups()
    if clave and clave.upper() not in ("[YOUR-PASSWORD]", "[YOUR-DATABASE-PASSWORD]"):
        raise Fallo("La dirección trae una contraseña escrita. Pégala con [YOUR-PASSWORD] en su lugar.")
    if not ENSAYO:
        if not re.search(r"\.supabase\.(com|co)$", servidor):
            raise Fallo("El servidor no es de Supabase.")
        if puerto != "5432":
            raise Fallo("Usa «Session pooler» (puerto 5432), no «Transaction pooler».")
    m = re.fullmatch(r"postgres\.([a-z0-9]{20})", usuario) or re.fullmatch(r"db\.([a-z0-9]{20})\.supabase\.co", servidor)
    if not m:
        raise Fallo("No se reconoce el proyecto en la dirección. Copia la de «Session pooler».")
    ref = m.group(1)
    return ref, dict(PGUSER=usuario, PGHOST=servidor, PGPORT=puerto, PGDATABASE=base,
                     PGSSLMODE="disable" if ENSAYO else "require", PGCONNECT_TIMEOUT="20")


class Sesion:
    """psql con una transacción de SOLO LECTURA abierta: todo se lee del mismo instante."""

    def __init__(self, env):
        self.errores = tempfile.TemporaryFile()
        self.p = subprocess.Popen([str(PG / "psql"), "-X", "-q", "-A", "-t", "-w", "-v", "ON_ERROR_STOP=1"],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self.errores, env=env)
        self.consultar("set statement_timeout = 0; set idle_in_transaction_session_timeout = 0;"
                       "begin transaction isolation level repeatable read, read only;")

    def consultar(self, sql):
        try:
            self.p.stdin.write((sql + "\n\\echo __FIN__\n").encode())
            self.p.stdin.flush()
        except BrokenPipeError:
            pass
        filas = []
        for linea in self.p.stdout:
            linea = linea.decode().rstrip("\n")
            if linea == "__FIN__":
                return filas
            filas.append(linea)
        self.p.wait()
        self.errores.seek(0)
        raise Fallo("La base de datos respondió con un error: " + self.errores.read().decode(errors="replace").strip()[:600])

    def cerrar(self):
        if self.p.poll() is None:
            try:
                self.p.stdin.close()
                self.p.wait(timeout=10)
            except (BrokenPipeError, subprocess.TimeoutExpired):
                self.p.kill()
        self.errores.close()


def lista(nombres):
    return ",".join(literal(n) for n in nombres)


def contar(consultar, tablas):
    if not tablas:
        return {}
    filas = consultar(" union all ".join(
        f"select json_build_array({literal(e + '.' + t)}, count(*))::text from {ident(e)}.{ident(t)}" for e, t in tablas) + ";")
    return dict(json.loads(f) for f in filas)


def contar_objetos(consultar, esquemas):
    e = lista(esquemas)
    fila = consultar(f"""select json_build_object(
      'políticas RLS', (select count(*) from pg_policies where schemaname in ({e})),
      'funciones', (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ({e})
         and not exists (select 1 from pg_depend d where d.objid=p.oid and d.classid='pg_proc'::regclass and d.deptype='e')),
      'triggers', (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
         where n.nspname in ({e}) and not t.tgisinternal),
      'restricciones', (select count(*) from pg_constraint c join pg_namespace n on n.oid=c.connamespace where n.nspname in ({e}) and c.contype in ('p','u','f','c')),
      'tablas con RLS', (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ({e}) and c.relrowsecurity)
    )::text;""")
    return json.loads(fila[0])


# ---------- Archivos ----------

def ruta_segura(raiz, bucket, nombre):
    partes = [bucket] + nombre.split("/")
    if any(p in ("", ".", "..") or "\0" in p for p in partes) or "/" in bucket:
        raise ValueError("nombre de archivo no válido")
    return raiz.joinpath(*partes)


class SinRedireccion(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # la clave secreta no debe viajar a otro servidor
        return None


ABRIDOR = urllib.request.build_opener(SinRedireccion)


def descargar(base, raiz, obj, clave):
    bucket, nombre, tamano, publico = obj
    destino = ruta_segura(raiz, bucket, nombre)
    url = f"{base}/storage/v1/object/{'public' if publico else 'authenticated'}/" + urllib.parse.quote(f"{bucket}/{nombre}", safe="/")
    cabeceras = {"User-Agent": "respaldo/1.0"}
    if not publico:
        cabeceras["apikey"] = clave
        if clave.startswith("eyJ"):
            cabeceras["Authorization"] = "Bearer " + clave
    destino.parent.mkdir(parents=True, exist_ok=True)
    ultimo = ""
    for intento in range(3):
        try:
            h, total = hashlib.sha256(), 0
            with ABRIDOR.open(urllib.request.Request(url, headers=cabeceras), timeout=60) as r, open(destino, "wb") as f:
                for trozo in iter(lambda: r.read(MB), b""):
                    f.write(trozo)
                    h.update(trozo)
                    total += len(trozo)
            if tamano is not None and total != tamano:
                raise OSError(f"tamaño {total} en vez de {tamano}")
            return {"bucket": bucket, "nombre": nombre, "bytes": total, "sha256": h.hexdigest()}
        except urllib.error.HTTPError as e:
            ultimo = f"HTTP {e.code}"
            if e.code in (400, 401, 403, 404):
                break
        except (OSError, urllib.error.URLError) as e:
            ultimo = str(e)
        time.sleep(1 + intento)
    destino.unlink(missing_ok=True)
    raise OSError(ultimo)


def descargar_todos(base, raiz, objetos, clave):
    hechos, fallidos = [], []
    with futuros.ThreadPoolExecutor(6) as grupo:
        tareas = {grupo.submit(descargar, base, raiz, o, clave): o for o in objetos}
        for i, t in enumerate(futuros.as_completed(tareas), 1):
            try:
                hechos.append(t.result())
            except (OSError, ValueError) as e:
                fallidos.append({"bucket": tareas[t][0], "nombre": tareas[t][1], "motivo": str(e)})
            if i % 50 == 0 or i == len(tareas):
                decir(f"   {i} de {len(tareas)} archivos")
    return sorted(hechos, key=lambda x: (x["bucket"], x["nombre"])), fallidos


# ---------- Copiar ----------

def copiar(direccion=None):
    if not (PG / "pg_dump").exists():
        raise Fallo("Falta PostgreSQL 17 (brew install postgresql@17).")
    ref, conexion = leer_conexion(direccion)
    decir(f"Proyecto: {ref}. Solo se va a leer.")
    env = entorno(**conexion, PGPASSWORD=getpass.getpass("Contraseña de la base de datos (no se muestra): "))
    sesion = Sesion(env)
    imagen = temporal = None
    montada = terminado = False
    try:
        version = int(sesion.consultar("show server_version_num;")[0])
        propia = int(re.search(r"(\d+)\.", subprocess.run([str(PG / "pg_dump"), "--version"], capture_output=True, text=True).stdout).group(1))
        if version // 10000 > propia:
            raise Fallo(f"El servidor usa PostgreSQL {version // 10000} y este Mac tiene la {propia}: hay que actualizarla.")

        esquemas = [f for f in sesion.consultar(
            "select distinct n.nspname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') "
            "and n.nspname !~ '^pg_' order by 1;") if f not in DE_SUPABASE]
        faltan = [e for e in ESENCIALES if e not in esquemas]
        if faltan:
            raise Fallo("No se encuentran los esquemas " + ", ".join(faltan) + ". ¿Es el proyecto correcto?")
        tablas, ilegibles = [], []
        for fila in sesion.consultar(
                "select json_build_array(n.nspname, c.relname, has_schema_privilege(n.oid,'USAGE') and has_table_privilege(c.oid,'SELECT'))::text "
                f"from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ({lista(esquemas)}) order by 1;"):
            e, t, puede = json.loads(fila)
            (tablas if puede else ilegibles).append((e, t))
        criticas = [t for t in ilegibles if t[0] not in ("auth", "storage") or t in (("auth", "users"), ("auth", "identities"), ("storage", "objects"), ("storage", "buckets"))]
        if criticas:
            raise Fallo("Sin permiso para leer: " + ", ".join(".".join(t) for t in criticas))

        objetos = [json.loads(f) for f in sesion.consultar(
            "select json_build_array(o.bucket_id, o.name, (o.metadata->>'size')::bigint, coalesce(b.public,false))::text "
            "from storage.objects o join storage.buckets b on b.id=o.bucket_id order by 1;")]
        # Los marcadores de carpeta vacía no tienen contenido que descargar.
        objetos = [o for o in objetos if not o[1].endswith("/.emptyFolderPlaceholder") and o[1] != ".emptyFolderPlaceholder"]
        privados = sum(not o[3] for o in objetos)
        peso = sum(o[2] or 0 for o in objetos) + int(sesion.consultar("select pg_database_size(current_database());")[0])
        DESTINO.mkdir(parents=True, exist_ok=True)
        os.chmod(DESTINO, 0o700)
        if shutil.disk_usage(DESTINO).free < peso + 1024 * MB:
            raise Fallo(f"No hay espacio: la copia ocupa hasta {peso // MB} MB y debe quedar 1 GB libre.")
        decir(f"Base: {len(tablas)} tablas. Archivos: {len(objetos)} ({privados} privados). Hasta {max(1, peso // MB)} MB.")

        clave = ""
        if privados:
            decir("Los archivos privados necesitan la clave secreta (Settings → API Keys → Secret keys).")
            clave = getpass.getpass("Clave secreta (no se muestra): ").strip()
            if not clave:
                raise Fallo("Sin la clave secreta la copia no incluiría los comprobantes.")

        decir("Elige una contraseña para la copia (12 caracteres o más). Sin ella la copia NO se puede abrir: guárdala en un lugar seguro.")
        cifrado = getpass.getpass("Contraseña de la copia: ")
        if len(cifrado) < 12:
            raise Fallo("La contraseña de la copia debe tener 12 caracteres o más.")
        if cifrado != getpass.getpass("Repítela: "):
            raise Fallo("Las contraseñas de la copia no coinciden.")

        imagen = DESTINO / f"5pro-{datetime.datetime.now():%Y-%m-%d-%H%M%S}.sparseimage"
        temporal = pathlib.Path(tempfile.mkdtemp(prefix="resp5pro-"))
        crear_imagen(imagen, cifrado)
        montar(imagen, cifrado, temporal, False)
        montada = True

        decir("1/3 Copiando la base de datos…")
        instante = sesion.consultar("select pg_export_snapshot();")[0]
        orden = [str(PG / "pg_dump"), "-w", "-Fc", f"--snapshot={instante}", "-f", str(temporal / "base.dump")]
        orden += [x for e in esquemas for x in ("-n", ident(e))]
        orden += [x for e, t in ilegibles for x in ("-T", f"{ident(e)}.{ident(t)}")]
        r = subprocess.run(orden, env=env, capture_output=True, text=True)
        if r.returncode:
            raise Fallo("pg_dump falló: " + r.stderr.strip()[:600])

        decir("2/3 Descargando los archivos…")
        base = os.environ["RESPALDO_URL"] if ENSAYO else f"https://{ref}.supabase.co"
        hechos, fallidos = descargar_todos(base, temporal / "archivos", objetos, clave)

        decir("3/3 Anotando los totales para poder comprobar la copia…")
        manifiesto = {
            "formato": 1, "proyecto": ref, "fecha": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
            "servidor": version, "esquemas": esquemas, "tablas_sin_permiso": [".".join(t) for t in ilegibles],
            "filas": contar(sesion.consultar, tablas), "objetos": contar_objetos(sesion.consultar, esquemas),
            "roles": sesion.consultar("select rolname from pg_roles where rolname !~ '^pg_' order by 1;"),
            "extensiones": sesion.consultar("select extname from pg_extension order by 1;"),
            "base_sha256": sha256(temporal / "base.dump"), "archivos": hechos, "archivos_fallidos": fallidos,
        }
        (temporal / "manifiesto.json").write_text(json.dumps(manifiesto, ensure_ascii=False, indent=1), encoding="utf8")
        desmontar(temporal)
        montada = False
        if fallidos:
            nueva = imagen.with_name(imagen.stem + "-INCOMPLETA.sparseimage")
            imagen.rename(nueva)
            imagen = nueva
        terminado = True
    finally:
        sesion.cerrar()
        if montada:
            desmontar(temporal)
        if temporal and temporal.exists():
            temporal.rmdir()
        if imagen and imagen.exists() and not terminado:
            imagen.unlink()  # copia a medias creada por esta misma ejecución

    decir()
    decir(f"Copia guardada: {imagen} ({imagen.stat().st_size // MB} MB)")
    decir(f"Filas: {sum(manifiesto['filas'].values())} en {len(tablas)} tablas. Archivos: {len(hechos)} de {len(objetos)}.")
    if ilegibles:
        decir("Tablas internas de Supabase sin permiso de lectura: " + ", ".join(manifiesto["tablas_sin_permiso"]))
    if fallidos:
        decir(f"ATENCIÓN: faltan {len(fallidos)} archivos. La lista está en manifiesto.json, dentro de la copia.")
        return 1
    decir("Falta comprobarla:")
    decir(f"  python3 -I supabase/respaldo/respaldo.py probar {imagen}")
    return 0


# ---------- Probar ----------

def probar(ruta):
    ruta = pathlib.Path(ruta).expanduser()
    if not ruta.is_file():
        raise Fallo("No existe ese archivo de copia.")
    clave = getpass.getpass("Contraseña de la copia: ")
    trabajo = pathlib.Path(tempfile.mkdtemp(prefix="r5p-", dir="/tmp"))  # ruta corta: límite del socket
    os.chmod(trabajo, 0o700)
    punto, datos = trabajo / "copia", trabajo / "pg"
    punto.mkdir()
    montada = encendido = False
    problemas = []
    try:
        montar(ruta, clave, punto, True)
        montada = True
        m = json.loads((punto / "manifiesto.json").read_text(encoding="utf8"))

        decir(f"Copia del {m['fecha']} (proyecto {m['proyecto']}).")
        decir("1/3 Revisando que nada esté dañado…")
        if sha256(punto / "base.dump") != m["base_sha256"]:
            raise Fallo("La copia de la base de datos está dañada.")
        malos = 0
        for a in m["archivos"]:
            f = ruta_segura(punto / "archivos", a["bucket"], a["nombre"])
            if not f.is_file() or f.stat().st_size != a["bytes"] or sha256(f) != a["sha256"]:
                malos += 1
        if malos:
            problemas.append(f"{malos} archivos dañados o ausentes")
        if m["archivos_fallidos"]:
            problemas.append(f"{len(m['archivos_fallidos'])} archivos no se pudieron descargar al hacer la copia")

        decir("2/3 Restaurando en una base temporal de este Mac…")
        env = entorno(PGHOST=str(trabajo), PGPORT="5432", PGUSER="postgres", PGDATABASE="ensayo")
        r = subprocess.run([str(PG / "initdb"), "-D", str(datos), "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C"], env=env, capture_output=True, text=True)
        if r.returncode:
            raise Fallo("No se pudo crear la base temporal: " + r.stderr[-400:])
        # Sin red: solo se puede entrar por un socket dentro de la carpeta privada.
        r = subprocess.run([str(PG / "pg_ctl"), "-D", str(datos), "-l", str(trabajo / "pg.log"), "-w", "-o", f"-k {trabajo} -c listen_addresses=''", "start"],
                           env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if r.returncode:
            raise Fallo("No se pudo iniciar la base temporal.")
        encendido = True

        def sql(texto, base="ensayo"):
            r = subprocess.run([str(PG / "psql"), "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", base], input=texto, env=env, capture_output=True, text=True)
            if r.returncode:
                raise Fallo("Error en la base temporal: " + r.stderr.strip()[:500])
            return r.stdout.splitlines()

        sql("create database ensayo;", "postgres")
        sql("".join(f"create role {ident(x)};" for x in m["roles"] if x != "postgres"))
        sql("create schema extensions; grant usage on schema extensions to public;")
        for ext in ("pgcrypto", "uuid-ossp"):
            if ext in m["extensiones"]:
                sql(f"create extension {ident(ext)} schema extensions;")
        r = subprocess.run([str(PG / "pg_restore"), "--no-owner", "-d", "ensayo", str(punto / "base.dump")], env=env, capture_output=True, text=True)
        errores = [x for x in re.findall(r"error: (.*)", r.stderr)
                   if 'schema "public" already exists' not in x and "errors ignored" not in x]
        if errores:
            problemas.append(f"{len(errores)} errores al restaurar")
            for x in errores[:10]:
                decir("   " + x[:200])

        decir("3/3 Comparando con los totales de producción…")
        existentes = set(sql("select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p');"))
        presentes = [tuple(t.split(".", 1)) for t in m["filas"] if t in existentes]
        filas = contar(sql, presentes)
        distintas = [t for t, n in m["filas"].items() if filas.get(t) != n]
        for t in distintas:
            decir(f"   {t}: {filas.get(t, 'no existe')} en vez de {m['filas'][t]}")
        if distintas:
            problemas.append(f"{len(distintas)} tablas con distinta cantidad de filas")
        objetos = contar_objetos(sql, m["esquemas"])
        for nombre, n in m["objetos"].items():
            if objetos[nombre] != n:
                problemas.append(f"{nombre}: {objetos[nombre]} en vez de {n}")
        decir()
        decir(f"Filas restauradas: {sum(filas.values())} de {sum(m['filas'].values())}, en {len(m['filas'])} tablas.")
        for nombre, n in m["objetos"].items():
            decir(f"{nombre[0].upper() + nombre[1:]}: {objetos[nombre]} de {n}.")
        decir(f"Archivos intactos: {len(m['archivos']) - malos} de {len(m['archivos']) + len(m['archivos_fallidos'])}.")
        decir(f"Cuentas de usuario: {filas.get('auth.users', 0)}.")
        if m["tablas_sin_permiso"]:
            decir("No incluidas (internas de Supabase): " + ", ".join(m["tablas_sin_permiso"]))
    finally:
        if encendido:
            subprocess.run([str(PG / "pg_ctl"), "-D", str(datos), "-m", "immediate", "-w", "stop"], env=entorno(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if montada:
            desmontar(punto)
        shutil.rmtree(trabajo, ignore_errors=True)
    decir()
    if problemas:
        decir("RESULTADO: LA COPIA TIENE PROBLEMAS")
        for p in problemas:
            decir(" - " + p)
        return 1
    decir("RESULTADO: COPIA CORRECTA. Se restauró completa y coincide. La base temporal ya se borró.")
    return 0


def main():
    os.umask(0o077)
    args = sys.argv[1:]
    try:
        if args[:1] == ["copiar"] and len(args) <= 2:
            return copiar(*args[1:])
        if len(args) == 2 and args[0] == "probar":
            return probar(args[1])
        decir(__doc__)
        return 2
    except Fallo as e:
        decir(f"\nNO SE COMPLETÓ: {e}")
        return 1
    except (KeyboardInterrupt, EOFError):
        decir("\nCancelado.")
        return 130


if __name__ == "__main__":
    sys.exit(main())
