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

console.log(fallos ? `\n${fallos} FALLO(S)` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
