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

console.log(fallos ? `\n${fallos} FALLO(S)` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
