// Permisos por rol, probados por HTTP contra el servidor en marcha (login ACTIVADO) con los usuarios de la DEMO.
//   Requisitos: `bun run dev` (o el servidor) en BASE, la DEMO creada, DEMO_PASSWORD en el .env y `bun run scripts/usuarios-demo.ts`.
//   bun run tests/roles.test-http.ts
// Solo lee y hace peticiones que deben ser rechazadas (no crea ni modifica datos).
const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const PASSWORD = process.env.DEMO_PASSWORD ?? "";
if (!PASSWORD) { console.log("Falta DEMO_PASSWORD en el .env"); process.exit(1); }
let fallos = 0;
const ok = (c: boolean, m: string) => { if (!c) fallos++; console.log(c ? "PASS" : "FAIL", m); };

async function sesion(usuario: string) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario, password: PASSWORD }) });
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  if (!r.ok || !cookie) throw new Error(`No se pudo entrar como ${usuario}: ${r.status} ${await r.text()}`);
  return cookie;
}
async function pedir(cookie: string | null, ruta: string, init: RequestInit = {}) {
  const r = await fetch(BASE + ruta, { ...init, redirect: "manual", headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) } });
  return { status: r.status, location: r.headers.get("location") ?? "", json: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
}

// ── Sin sesión ──
let r = await pedir(null, "/");
ok(r.status >= 300 && r.status < 400 && r.location.endsWith("/inicio"), "sin sesión: / lleva a la página pública /inicio");
r = await pedir(null, "/stock");
ok(r.location.includes("/login?next=%2Fstock"), "sin sesión: /stock lleva al login y vuelve después");
r = await pedir(null, "/api/v1/ordenes");
ok(r.status === 401, "sin sesión: las APIs responden 401");
r = await pedir(null, "/inicio");
ok(r.status === 200, "sin sesión: /inicio es pública");
const malo = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "usuario.inexistente", password: "Incorrecta123" }) });
ok(malo.status === 401, "login con usuario inexistente se rechaza");

// ── Datos de referencia (como administrador) ──
const admin = await sesion("demo.admin");
const est = (await pedir(admin, "/api/v1/estructura")).json;
const almacenes = est.empresas[0].obras.flatMap((o: { almacenes: { id: string; codigo: string }[] }) => o.almacenes);
const id = (c: string) => almacenes.find((a: { codigo: string }) => a.codigo === c).id as string;
const ordenes = (await pedir(admin, "/api/v1/ordenes")).json.ordenes as { id: string; almacenId: string; estado: string }[];
const deYola = ordenes.find((o) => o.almacenId === id("YPONCE") && o.estado === "PENDIENTE")!;
const ajena = ordenes.find((o) => o.almacenId !== id("YPONCE"))!;
const enAprobacion = ordenes.find((o) => o.estado === "LISTA");
r = await pedir(admin, "/api/v1/usuarios");
ok(r.status === 200, "admin: gestiona usuarios");

// ── Técnico ──
const yola = await sesion("demo.yola");
r = await pedir(yola, "/");
ok(r.location.endsWith("/tecnico"), "técnico: / lo lleva a su vista /tecnico");
for (const p of ["/transferencias", "/liquidaciones", "/stock", "/usuarios", "/liquidaciones/cargar"]) {
  r = await pedir(yola, p);
  ok(r.location.endsWith("/tecnico"), `técnico: no entra a ${p}`);
}
r = await pedir(yola, `/stock/${id("YPONCE")}`);
ok(r.status === 200, "técnico: entra a SU stock");
r = await pedir(yola, `/stock/${id("NORTE")}`);
ok(r.location.endsWith("/tecnico"), "técnico: no entra al stock de Almacén Norte");
r = await pedir(yola, "/api/v1/ordenes?almacenId=" + id("NORTE"));
ok(r.status === 200 && r.json.ordenes.length > 0 && r.json.ordenes.every((o: { almacenId: string }) => o.almacenId === id("YPONCE")), "técnico: la lista solo trae SUS SOT aunque pida otro almacén");
r = await pedir(yola, `/api/v1/ordenes/${ajena.id}`);
ok(r.status === 403, "técnico: no abre la SOT de otro técnico");
r = await pedir(yola, `/api/v1/ordenes/${deYola.id}`);
ok(r.status === 200, "técnico: abre su SOT");
r = await pedir(yola, `/api/v1/ordenes/${deYola.id}`, { method: "POST", body: JSON.stringify({ accion: "liquidar" }) });
ok(r.status === 403, "técnico: no puede validar (liquidar)");
r = await pedir(yola, `/api/v1/ordenes/${deYola.id}`, { method: "POST", body: JSON.stringify({ accion: "cancelar" }) });
ok(r.status === 403, "técnico: no puede cancelar");
r = await pedir(yola, "/api/v1/stock?almacenId=" + id("NORTE"));
ok(r.status === 403, "técnico: la API de stock no le da el de otro almacén");
r = await pedir(yola, "/api/v1/stock?almacenId=" + id("YPONCE"));
ok(r.status === 200, "técnico: la API de stock le da el suyo");
r = await pedir(yola, "/api/v1/documentos?clase=transferencias");
ok(r.status === 403, "técnico: no ve documentos de almacén");
r = await pedir(yola, "/api/v1/ordenes/carga", { method: "POST", body: JSON.stringify({ filas: [] }) });
ok(r.status === 403, "técnico: no carga SOT");
r = await pedir(yola, "/api/v1/ordenes", { method: "POST", body: JSON.stringify({}) });
ok(r.status === 403, "técnico: no crea SOT");

// ── Almacenero ──
const almacen = await sesion("demo.almacen");
r = await pedir(almacen, "/api/v1/usuarios");
ok(r.status === 403, "almacenero: no gestiona usuarios");
r = await pedir(almacen, "/api/v1/documentos?clase=transferencias");
ok(r.status === 200, "almacenero: ve las transferencias");
if (enAprobacion) {
  r = await pedir(almacen, `/api/v1/ordenes/${enAprobacion.id}`, { method: "POST", body: JSON.stringify({ accion: "liquidar" }) });
  ok(r.status === 403, "almacenero: no valida liquidaciones");
}
r = await pedir(almacen, "/api/v1/ordenes/carga", { method: "POST", body: JSON.stringify({ filas: [] }) });
ok(r.status === 403, "almacenero: no carga SOT");

// ── Logística ──
const logistica = await sesion("demo.logistica");
r = await pedir(logistica, "/api/v1/usuarios");
ok(r.status === 403, "logística: no gestiona usuarios (solo el admin)");
r = await pedir(logistica, "/api/v1/ordenes/carga", { method: "POST", body: JSON.stringify({ filas: [] }) });
ok(r.status === 400, "logística: sí puede cargar SOT (rechazo solo por datos vacíos)");
r = await pedir(logistica, "/liquidaciones");
ok(r.status === 200, "logística: entra a Liquidaciones");

// ── Pantallas y APIs nuevas (29/11): reportes, equipos, devoluciones, herramientas, avisos ──
r = await pedir(null, "/api/v1/avisos");
ok(r.status === 401, "sin sesión: la campana de avisos responde 401");
for (const p of ["/equipos", "/cuadre", "/retirados", "/herramientas", "/consumo", "/valorizado"]) {
  r = await pedir(yola, p);
  ok(r.location.endsWith("/tecnico"), `técnico: no entra a ${p}`);
}
for (const api of ["/api/v1/equipos/lista", "/api/v1/cuadre", "/api/v1/retirados", "/api/v1/herramientas", "/api/v1/consumo", "/api/v1/valorizado"]) {
  r = await pedir(yola, api);
  ok(r.status === 403, `técnico: la API ${api} responde 403`);
}
r = await pedir(yola, "/api/v1/avisos");
ok(r.status === 200, "técnico: ve su campana de avisos");
r = await pedir(yola, "/api/v1/reabastecimiento");
ok(r.status === 200, "técnico: abre su pedido de reabastecimiento");
r = await pedir(yola, "/solicitudes");
ok(r.status === 200, "técnico: entra a Mis solicitudes");
r = await pedir(yola, "/api/v1/equipos/macs", { method: "POST", body: JSON.stringify({ filas: [{ serie: "X" }], guardar: false }) });
ok(r.status === 403, "técnico: no completa MAC");
r = await pedir(admin, "/api/v1/movimientos", { method: "POST", body: JSON.stringify({}) });
ok(r.status === 405, "nadie registra movimientos directos (sin flujo de documentos)");

r = await pedir(almacen, "/api/v1/cuadre");
ok(r.status === 200 && r.json.tecnicos.length > 0 && r.json.tecnicos.every((t: { zona: string | null }) => t.zona === "Almacen Norte"), "almacenero: el cuadre solo trae los técnicos de su zona");
r = await pedir(almacen, "/api/v1/retirados", { method: "POST", body: JSON.stringify({ almacenId: id("YPONCE"), equipoIds: ["x"] }) });
ok(r.status === 403, "almacenero: no crea la devolución desde el stock de un técnico");
r = await pedir(almacen, "/api/v1/herramientas", { method: "POST", body: JSON.stringify({ almacenId: id("YPONCE") }) });
ok(r.status === 403, "almacenero: no crea la devolución de herramientas de un técnico");

const ajuste = { tipoOperacion: "AJUSTE_INVENTARIO", almacenDestinoId: id("NORTE"), items: [] };
r = await pedir(logistica, "/api/v1/documentos?clase=ajustes", { method: "POST", body: JSON.stringify(ajuste) });
ok(r.status === 403, "logística: no hay ajustes de inventario");
r = await pedir(admin, "/api/v1/documentos?clase=ajustes", { method: "POST", body: JSON.stringify(ajuste) });
ok(r.status === 403, "admin: tampoco hay ajustes de inventario");
r = await pedir(logistica, "/api/v1/valorizado");
ok(r.status === 200, "logística: ve el stock valorizado");

// ── Alta de empresas y Primeros pasos (29/11) ──
r = await pedir(admin, "/api/auth/me");
ok(r.json?.usuario?.esPlataforma === false, "admin de DEMO: su sesión no tiene permisos de dueño de Pirwa");
r = await pedir(admin, "/api/v1/plataforma/empresas");
ok(r.status === 403, "admin de una empresa cliente: no ve las empresas de Pirwa");
r = await pedir(admin, "/api/v1/plataforma/empresas", { method: "POST", body: JSON.stringify({}) });
ok(r.status === 403, "admin de una empresa cliente: no da de alta empresas");
r = await pedir(admin, "/api/v1/plataforma/empresas", { method: "PATCH", body: JSON.stringify({ id: "x", activo: false }) });
ok(r.status === 403, "admin de una empresa cliente: no suspende empresas");
r = await pedir(admin, "/api/v1/plataforma/empresas", { method: "PATCH", body: JSON.stringify({ id: "x", accion: "nuevo_acceso" }) });
ok(r.status === 403, "admin de una empresa cliente: no genera accesos de otras empresas");
r = await pedir(admin, "/api/v1/primeros-pasos");
ok(r.status === 200 && r.json.total === 6 && r.json.pasos.length === 7, "admin: ve sus primeros pasos");
r = await pedir(logistica, "/api/v1/primeros-pasos");
ok(r.status === 200, "logística: ve los primeros pasos");
r = await pedir(almacen, "/api/v1/primeros-pasos");
ok(r.status === 403, "almacenero: no ve los primeros pasos");
r = await pedir(yola, "/api/v1/primeros-pasos");
ok(r.status === 403, "técnico: no ve los primeros pasos");
r = await pedir(yola, "/primeros-pasos");
ok(r.location.endsWith("/tecnico"), "técnico: no entra a Primeros pasos");
r = await pedir(logistica, "/api/v1/primeros-pasos", { method: "POST", body: JSON.stringify({ accion: "zonas", obraId: "x", nombres: ["Zona QA"] }) });
ok(r.status === 403, "logística: no crea almacenes de zona");
r = await pedir(logistica, "/api/v1/personas/lote", { method: "POST", body: JSON.stringify({ accion: "usuarios", guardar: false }) });
ok(r.status === 403, "logística: no crea usuarios de técnicos en lote");

// ── Inicio del técnico: su bloc de notas, su horario y el valor de su stock (30/11) ──
r = await pedir(yola, "/api/v1/mis-notas");
ok(r.status === 200 && Array.isArray(r.json.notas), "técnico: abre su bloc de notas");
r = await pedir(yola, "/api/v1/mi-horario");
ok(r.status === 200 && Array.isArray(r.json.actividades), "técnico: abre su horario");
r = await pedir(yola, "/api/v1/mis-notas", { method: "PATCH", body: JSON.stringify({ id: "nota-de-otro", fijada: true }) });
ok(r.status === 404, "técnico: no puede tocar una nota que no es suya");
r = await pedir(yola, "/api/v1/mi-horario?id=actividad-de-otro", { method: "DELETE" });
ok(r.status === 404, "técnico: no puede borrar una actividad que no es suya");
r = await pedir(yola, `/api/v1/stock?almacenId=${id("YPONCE")}`);
ok(r.status === 200 && r.json.stock.every((f: { precio?: unknown }) => "precio" in f), "técnico: su stock trae el precio para calcular el valor");
r = await pedir(null, "/api/v1/mis-notas");
ok(r.status === 401, "sin sesión: el bloc de notas responde 401");

// ── Historial de cambios (30/11) ──
r = await pedir(admin, "/api/v1/historial?dias=7");
ok(r.status === 200 && Array.isArray(r.json.registros), "admin: ve el historial de cambios");
r = await pedir(almacen, "/api/v1/historial");
ok(r.status === 403, "almacenero: no ve el historial");
r = await pedir(yola, "/api/v1/historial");
ok(r.status === 403, "técnico: no ve el historial");
r = await pedir(admin, "/api/v1/seguridad");
ok(r.status === 200 && typeof r.json.resumen?.sesiones === "number", "admin: ve el panel de seguridad");
for (const [nombre, c] of [["logística", logistica], ["almacenero", almacen], ["técnico", yola]] as const) {
  r = await pedir(c, "/api/v1/seguridad");
  ok(r.status === 403, `${nombre}: no ve el panel de seguridad`);
  r = await pedir(c, "/api/v1/seguridad", { method: "POST", body: JSON.stringify({ accion: "desbloquear", usuarioId: "x" }), headers: { "Content-Type": "application/json" } });
  ok(r.status === 403, `${nombre}: no puede cerrar sesiones ni desbloquear`);
}
const cab = await fetch(`${BASE}/login`, { redirect: "manual" });
// Peticiones desde otro sitio (CSRF): se rechazan aunque haya sesión
const csrf = await fetch(`${BASE}/api/v1/seguridad`, { method: "POST", headers: { "Content-Type": "application/json", cookie: admin, Origin: "https://sitio-malo.example" }, body: JSON.stringify({ accion: "desbloquear", usuarioId: "x" }) });
ok(csrf.status === 403 && String((await csrf.json()).error).includes("no viene de Pirwa"), "petición desde otro sitio: bloqueada aunque haya sesión abierta");
const mismo = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: JSON.stringify({ usuario: "usuario.inexistente", password: "x" }) });
ok(mismo.status === 401, "petición desde Pirwa mismo: pasa (y responde lo normal)");
// Lectores de archivos del sistema anterior: solo admin, logística y almacenero
for (const ruta of ["/api/import-excel", "/api/import-stock-excel", "/api/import-operaciones", "/api/import-pedido", "/api/import-inventario", "/api/import-recepcion-pdf"]) {
  r = await pedir(yola, ruta, { method: "POST", body: "{}" });
  ok(r.status === 403, `técnico: no puede subir archivos a ${ruta}`);
}
// Límite por conexión: 20 intentos fallidos desde una misma IP bloquean esa IP 15 minutos
const ipFalsa = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
let ultimo = 0;
for (let i = 0; i < 21; i++) {
  const x = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ipFalsa }, body: JSON.stringify({ usuario: `no.existe.${i}`, password: "Incorrecta123" }) });
  ultimo = x.status;
}
ok(ultimo === 429, `21.º intento fallido desde la misma IP: bloqueado (${ultimo})`);
const otraIp = await fetch(`${BASE}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": "203.0.113.250" }, body: JSON.stringify({ usuario: "no.existe", password: "Incorrecta123" }) });
ok(otraIp.status === 401, "desde otra IP se sigue pudiendo intentar");
ok(cab.headers.get("x-frame-options") === "DENY" && !!cab.headers.get("strict-transport-security") && cab.headers.get("x-content-type-options") === "nosniff" && !cab.headers.get("x-powered-by"), "cabeceras de seguridad presentes (sin X-Powered-By)");

// ── Separación entre empresas: datos del sistema anterior y buzón (30/11) ──
r = await pedir(admin, "/api/sync?deviceId=lemcorp-shared");
ok(r.status === 200 && r.json?.payload === null && r.json?.sinDatos === true, "otra empresa (DEMO): no recibe los datos del sistema anterior de LEMCORP");
r = await pedir(admin, "/api/sync", { method: "POST", body: JSON.stringify({ deviceId: "lemcorp-shared", payload: { products: [] } }) });
ok(r.status === 403, "otra empresa (DEMO): no puede sobrescribir los datos del sistema anterior");
r = await pedir(admin, "/api/correo");
ok(r.status === 403, "otra empresa (DEMO): no lee el buzón del dueño");
r = await pedir(admin, "/api/auth/me");
ok(r.json?.usuario?.empresaDuena === false, "la sesión de DEMO dice que no es la empresa del dueño");

// ── Estado del sistema (para monitores) y cabeceras de aislamiento ──
const salud = await fetch(`${BASE}/api/salud`);
const sj = await salud.json();
ok(salud.status === 200 && sj.ok === true && sj.base === "ok" && Object.keys(sj).length <= 6, `estado del sistema público y sin datos (${sj.ms} ms)`);
ok(cab.headers.get("cross-origin-opener-policy") === "same-origin" && cab.headers.get("x-permitted-cross-domain-policies") === "none", "cabeceras de aislamiento presentes");
r = await pedir(admin, "/api/v1/seguridad?vista=integridad");
ok(r.status === 200 && Array.isArray(r.json.chequeos), `admin: verificación de integridad (${(r.json?.chequeos ?? []).filter((c: { n: number }) => c.n > 0).length} con observaciones)`);
for (const [nombre, c] of [["logística", logistica], ["almacenero", almacen], ["técnico", yola]] as const) {
  r = await pedir(c, "/api/v1/seguridad?vista=respaldo");
  ok(r.status === 403, `${nombre}: no puede descargar la copia de seguridad`);
}
const copiaHttp = await fetch(`${BASE}/api/v1/seguridad?vista=respaldo`, { headers: { cookie: admin } });
const copiaTexto = await copiaHttp.text();
ok(copiaHttp.status === 200 && (copiaHttp.headers.get("content-disposition") ?? "").includes("attachment") && !copiaTexto.includes("passwordHash"), "admin: descarga la copia de seguridad (archivo, sin contraseñas)");

// ── Política de contenido (CSP en modo reporte): los avisos del navegador quedan en el registro ──
ok(!!cab.headers.get("content-security-policy-report-only")?.includes("report-uri /api/csp-report"), "política de contenido en modo reporte presente");
const csp = await fetch(`${BASE}/api/csp-report`, { method: "POST", headers: { "Content-Type": "application/csp-report" }, body: JSON.stringify({ "csp-report": { "document-uri": `${BASE}/stock`, "violated-directive": "script-src", "blocked-uri": `https://qa-script-malo.example/${Date.now()}.js` } }) });
ok(csp.status === 204, "el aviso del navegador se recibe sin pedir sesión");
// ── Tamaño máximo de los datos ──
const gigante = await fetch(`${BASE}/api/v1/socios`, { method: "POST", headers: { "Content-Type": "application/json", cookie: admin }, body: JSON.stringify({ nombre: "x".repeat(6 * 1024 * 1024) }) });
ok(gigante.status === 413, `datos de más de 5 MB: rechazados (${gigante.status})`);

// ── Registro del sistema: lo de arriba quedó anotado (y no se puede falsear el usuario con cabeceras) ──
const { db } = await import(import.meta.dir + "/../src/lib/db.ts");
const desde = new Date(Date.now() - 10 * 60_000);
const demoId = (await pedir(admin, "/api/auth/me")).json?.usuario?.empresaId as string;
await fetch(`${BASE}/api/v1/usuarios`, { headers: { cookie: yola, "x-pirwa-usuario": "Usuario%20Falso", "x-pirwa-uid": "falso" } });
await Bun.sleep(1500);
const evs = await db.eventoSistema.findMany({ where: { createdAt: { gte: desde } } });
ok(evs.some((e) => e.tipo === "Petición desde otro sitio" && e.detalle?.includes("sitio-malo.example")), "registro: la petición desde otro sitio quedó anotada");
ok(evs.some((e) => e.tipo === "IP bloqueada por intentos" && e.ip === ipFalsa), "registro: la IP bloqueada quedó anotada");
ok(evs.some((e) => e.tipo === "Usuario inexistente" && e.detalle?.includes("no.…(")) && !evs.some((e) => e.detalle?.includes("no.existe")), "registro: los intentos con usuarios que no existen quedaron anotados, sin guardar lo tecleado completo");
ok(evs.some((e) => e.tipo === "Descarga de copia de seguridad"), "registro: la descarga de la copia de seguridad quedó anotada");
ok(evs.some((e) => e.tipo === "Contenido fuera de la política (CSP)" && e.detalle?.includes("qa-script-malo.example")), "registro: el aviso de la política de contenido quedó anotado");
const negado = evs.find((e) => e.tipo === "Acceso negado" && e.ruta === "/api/v1/usuarios");
ok(!!negado && negado.usuario !== "Usuario Falso" && negado.usuarioId !== "falso", `registro: acceso negado con el usuario real, no el de cabeceras falsas (${negado?.usuario})`);
r = await pedir(admin, "/api/v1/seguridad?vista=registro&dias=1");
ok(r.status === 200 && Array.isArray(r.json.eventos), "admin: ve el registro del sistema");
r = await pedir(logistica, "/api/v1/seguridad?vista=registro");
ok(r.status === 403, "logística: no ve el registro del sistema");
// Limpieza de lo que generó esta prueba
await db.eventoSistema.deleteMany({ where: { createdAt: { gte: desde }, OR: [
  { ip: { in: [ipFalsa, "203.0.113.250"] } }, { detalle: { contains: "sitio-malo.example" } }, { detalle: { contains: "no.…(" } },
  { detalle: { contains: "usuario.inexistente" } }, { detalle: { contains: "qa-script-malo.example" } }, { empresaId: demoId }, { empresaId: null, ip: null },
] } });
// ── Tope de peticiones por usuario (al final: deja a ese usuario esperando un minuto) ──
const rafaga = await sesion("demo.almacen");
const respuestas: number[] = [];
for (let i = 0; i < 8; i++) respuestas.push(...await Promise.all(Array.from({ length: 40 }, () => fetch(`${BASE}/api/auth/me`, { headers: { cookie: rafaga } }).then((x) => x.status))));
ok(respuestas.includes(429) && respuestas.filter((x) => x === 200).length <= 300, `más de 300 peticiones por minuto: se frenan (${respuestas.filter((x) => x === 429).length} rechazadas)`);
await Bun.sleep(1500);
ok(!!(await db.eventoSistema.findFirst({ where: { tipo: "Demasiadas peticiones", createdAt: { gte: desde } } })), "registro: la ráfaga de peticiones quedó anotada");
await db.eventoSistema.deleteMany({ where: { createdAt: { gte: desde }, empresaId: demoId } });
await db.$disconnect();

console.log(fallos ? `\n${fallos} FALLO(S)` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
