// Recorrido de una empresa nueva por HTTP, contra el servidor en marcha: se da de alta (con la misma función que usa
// la pantalla Empresas clientes), su administrador entra, cambia la contraseña y completa los Primeros pasos con las
// mismas APIs que usan las pantallas; luego entra un técnico creado en lote, se suspende la empresa y se le da un nuevo acceso.
// Empresa TEMPORAL (se borra al final). No imprime contraseñas ni cookies.
//   bun run tests/alta-empresa.test-http.ts      (servidor en BASE_URL, por defecto http://localhost:3001)
const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const P = import.meta.dir + "/../src/lib/";
const plataforma = await import(P + "server/plataforma.ts");
const { COOKIE_SESION } = await import(P + "auth-shared.ts");
const { db } = await import(P + "db.ts");

let fallos = 0;
const ok = (c: boolean, m: string) => { if (!c) fallos++; console.log(c ? "PASS" : "FAIL", m); };

type Sesion = { cookie: string };
async function pedir(s: Sesion, ruta: string, cuerpo?: unknown, metodo?: string) {
  const r = await fetch(BASE + ruta, {
    method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
    redirect: "manual",
    headers: { "Content-Type": "application/json", ...(s.cookie ? { cookie: s.cookie } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  // La sesión cambia al entrar y al cambiar la contraseña: se guarda la cookie nueva (sin mostrarla)
  for (const c of r.headers.getSetCookie()) {
    const par = c.split(";")[0];
    if (par.startsWith(`${COOKIE_SESION}=`) && par.length > COOKIE_SESION.length + 1) s.cookie = par;
  }
  return { status: r.status, location: r.headers.get("location") ?? "", json: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
}
const clave = () => `Qa-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}7x`;

const sufijo = Date.now().toString(36).slice(-6);
const NOMBRE = `ZZ QA Recorrido ${sufijo}`;
const base = 42_000_000 + Math.floor(Math.random() * 7_000_000);
const dni = (i: number) => String(base + i);
let empresaId = "";

try {
  const alta = await plataforma.crearEmpresaCompleta({
    empresa: { nombre: NOMBRE }, proyecto: "Proyecto QA", zonas: ["Almacén Norte QA"],
    admin: { nombre: "Admin Recorrido QA", usuario: `qa.recorrido.${sufijo}` },
  });
  empresaId = alta.empresa.id;
  const admin: Sesion = { cookie: "" };

  // ── El administrador entra por primera vez ──
  let r = await pedir(admin, "/api/auth/login", { usuario: alta.admin.usuario, password: alta.passwordTemporal });
  ok(r.status === 200 && r.json?.debeCambiarPassword === true && !!admin.cookie, "administrador nuevo: entra con la contraseña temporal");
  r = await pedir(admin, "/primeros-pasos");
  ok(r.status >= 300 && r.status < 400 && r.location.includes("/cambiar-password"), "con contraseña temporal: primero debe cambiarla");
  r = await pedir(admin, "/api/v1/primeros-pasos");
  ok(r.status === 403, "con contraseña temporal: las APIs esperan al cambio");
  const nueva = clave();
  r = await pedir(admin, "/api/auth/password", { actual: alta.passwordTemporal, nueva });
  ok(r.status === 200, "cambia la contraseña temporal");
  r = await pedir(admin, "/primeros-pasos");
  ok(r.status === 200, "ya entra a Primeros pasos");

  // ── Primeros pasos con las APIs de la pantalla ──
  r = await pedir(admin, "/api/v1/primeros-pasos");
  ok(r.status === 200 && r.json.listos === 1 && r.json.total === 6, `empresa nueva: ${r.json?.listos} de ${r.json?.total}`);
  const obraId = r.json.obras[0].id as string;
  r = await pedir(admin, "/api/v1/plataforma/empresas");
  ok(r.status === 403, "el administrador de la contrata no ve las demás empresas");

  r = await pedir(admin, "/api/v1/primeros-pasos", { accion: "zonas", obraId, nombres: ["Almacén Sur QA", "almacen sur qa"] });
  ok(r.status === 200 && r.json.creados.length === 1, "crea un almacén de zona más desde la guía (los repetidos cuentan una vez)");
  r = await pedir(admin, "/api/v1/socios", { nombre: "Operador QA", categoria: "CLIENTE" });
  ok(r.status === 201, "registra su operador");
  r = await pedir(admin, "/api/v1/productos", { sku: "QA-CAB", nombre: "Cable QA" });
  ok(r.status === 201, "crea un producto");
  const cableId = r.json?.creado?.id as string;

  const filas = [
    { tecnico: "Quispe Mamani Juan QA", dni: dni(1), zona: "Almacén Norte QA" },
    { tecnico: "Huaman Rojas Ana QA", dni: dni(2), zona: "almacen sur qa" },
  ];
  r = await pedir(admin, "/api/v1/personas/lote", { accion: "completar", filas, guardar: false, crearNuevos: true });
  ok(r.status === 200 && r.json.resultados.every((x: { estado: string }) => x.estado === "crea"), "técnicos desde Excel: la revisión dice «Se crea» en ambos");
  r = await pedir(admin, "/api/v1/personas/lote", { accion: "completar", filas, guardar: true, crearNuevos: true });
  ok(r.status === 200 && r.json.actualizados === 2, "técnicos desde Excel: 2 dados de alta con su almacén en su zona");
  r = await pedir(admin, "/api/v1/personas/lote", { accion: "usuarios", guardar: true });
  const creados = (r.json?.creados ?? []) as { usuario: string; password: string }[];
  ok(r.status === 200 && creados.length === 2, "usuarios de técnicos: 2 creados (usuario = DNI)");

  r = await pedir(admin, "/api/v1/documentos?clase=recepciones", {
    tipoOperacion: "COMPRA", almacenDestinoId: alta.zonas[0].id, documento: "GR-QA-1", items: [{ productoId: cableId, cantidad: 20 }],
  });
  ok(r.status === 201, `crea su primera recepción${r.status === 201 ? "" : ` (${r.status}: ${r.json?.error})`}`);
  const recId = r.json?.documento?.id as string;
  for (const accion of ["revision", "aprobar", "validar"]) {
    r = await pedir(admin, `/api/v1/documentos/${recId}`, { accion });
    ok(r.status === 200, `recepción: ${accion}`);
  }
  r = await pedir(admin, "/api/v1/primeros-pasos");
  ok(r.status === 200 && r.json.listos === r.json.total, `empresa lista: ${r.json?.listos} de ${r.json?.total}`);

  // ── Historial de cambios: lo que se hizo quedó registrado ──
  r = await pedir(admin, "/api/v1/historial?dias=1");
  const acciones = (r.json?.registros ?? []).map((x: { accion: string; entidad: string }) => `${x.accion} ${x.entidad}`);
  ok(r.status === 200 && ["Creó Recepción", "Envió a revisión Recepción", "Aprobó Recepción", "Validó Recepción", "Creó Socio", "Creó Producto", "Cargó desde Excel Técnico", "Creó usuarios en lote Técnico"].every((a) => acciones.includes(a)), `historial con lo que hizo el administrador (${acciones.length} registros)`);

  // ── Seguridad: un intento fallido queda registrado y el administrador lo ve en su panel ──
  r = await pedir({ cookie: "" }, "/api/auth/login", { usuario: alta.admin.usuario, password: "Incorrecta-QA-1" });
  ok(r.status === 401, "contraseña equivocada: no entra");
  r = await pedir(admin, "/api/v1/seguridad");
  ok(r.status === 200 && r.json.resumen.fallidos30 >= 1 && r.json.resumen.entradas7 >= 1 && r.json.sesiones.some((x: { actual: boolean }) => x.actual), `panel de seguridad: ${r.json?.resumen?.fallidos30} intento(s) fallido(s), ${r.json?.resumen?.entradas7} entrada(s), su sesión abierta`);

  // ── Un técnico creado en lote entra ──
  const tecnico: Sesion = { cookie: "" };
  r = await pedir(tecnico, "/api/auth/login", { usuario: creados[0]?.usuario ?? "", password: creados[0]?.password ?? "" });
  ok(r.status === 200 && r.json?.debeCambiarPassword === true, "técnico creado en lote: entra con su DNI y su contraseña temporal");
  r = await pedir(tecnico, "/api/auth/password", { actual: creados[0]?.password ?? "", nueva: clave() });
  r = await pedir(tecnico, "/");
  ok(r.location.endsWith("/tecnico"), "técnico: tras cambiar la contraseña va a su vista");
  r = await pedir(tecnico, "/api/v1/primeros-pasos");
  ok(r.status === 403, "técnico: no ve los primeros pasos");
  r = await pedir(tecnico, "/api/v1/seguridad");
  ok(r.status === 403, "técnico: no ve el panel de seguridad");

  // ── Suspender la empresa ──
  await plataforma.cambiarEstadoEmpresa(empresaId, false);
  r = await pedir(admin, "/api/v1/primeros-pasos");
  ok(r.status === 401, "suspendida: la sesión abierta del administrador deja de servir");
  r = await pedir({ cookie: "" }, "/api/auth/login", { usuario: alta.admin.usuario, password: nueva });
  ok(r.status === 403 && String(r.json?.error).includes("suspendido"), `suspendida: no puede entrar ("${r.json?.error}")`);
  await plataforma.cambiarEstadoEmpresa(empresaId, true);
  r = await pedir(admin, "/api/auth/login", { usuario: alta.admin.usuario, password: nueva });
  ok(r.status === 200, "reactivada: vuelve a entrar");

  // ── Entrada desde un equipo nuevo: queda en el registro y la campana le avisa ──
  const conEquipo = async (ua: string) => {
    const x = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": ua }, body: JSON.stringify({ usuario: alta.admin.usuario, password: nueva }) });
    const c = x.headers.getSetCookie().map((v) => v.split(";")[0]).find((v) => v.startsWith(`${COOKIE_SESION}=`)) ?? "";
    return { status: x.status, cookie: c };
  };
  await conEquipo("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36");
  await Bun.sleep(800);
  const celu = await conEquipo("Mozilla/5.0 (Linux; Android 14; SM-A54) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
  await Bun.sleep(1200);
  const nuevoEq = await db.eventoSistema.findFirst({ where: { empresaId, tipo: "Entrada desde un equipo nuevo" }, orderBy: { createdAt: "desc" } });
  ok(celu.status === 200 && !!nuevoEq?.detalle?.includes("Celular Android"), `entrada desde un equipo nuevo: anotada (${nuevoEq?.detalle})`);
  r = await pedir({ cookie: celu.cookie }, "/api/v1/avisos");
  ok(r.status === 200 && (r.json?.avisos ?? []).some((a: { id: string }) => a.id === "equipo-nuevo"), "la campana le avisa de la entrada desde un equipo nuevo");

  // ── Nuevo acceso (el dueño le genera otra contraseña temporal) ──
  const acceso = await plataforma.nuevoAccesoAdmin(empresaId);
  r = await pedir(admin, "/api/v1/primeros-pasos");
  ok(r.status === 401, "nuevo acceso: la sesión abierta se cierra");
  r = await pedir({ cookie: "" }, "/api/auth/login", { usuario: alta.admin.usuario, password: nueva });
  ok(r.status === 401, "nuevo acceso: la contraseña anterior ya no sirve");
  r = await pedir(admin, "/api/auth/login", { usuario: alta.admin.usuario, password: acceso.passwordTemporal });
  ok(r.status === 200 && r.json?.debeCambiarPassword === true, "nuevo acceso: entra con la nueva temporal y debe cambiarla");
} finally {
  const ids = new Set([empresaId, ...(await db.empresa.findMany({ where: { nombre: NOMBRE }, select: { id: true } })).map((e) => e.id)].filter(Boolean));
  for (const id of ids) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId: id } } });
    await db.movimiento.deleteMany({ where: { empresaId: id } });
    await db.equipo.deleteMany({ where: { empresaId: id } });
    await db.stock.deleteMany({ where: { almacen: { empresaId: id } } });
    await db.producto.deleteMany({ where: { empresaId: id } });
    await db.usuario.deleteMany({ where: { empresaId: id } }); // sus sesiones se borran en cascada
    await db.auditoria.deleteMany({ where: { empresaId: id } });
    await db.eventoSistema.deleteMany({ where: { empresaId: id } });
    await db.socio.deleteMany({ where: { empresaId: id } });
    await db.persona.updateMany({ where: { empresaId: id }, data: { almacenId: null } });
    await db.persona.deleteMany({ where: { empresaId: id } });
    await db.ubicacion.deleteMany({ where: { empresaId: id } });
    await db.almacen.updateMany({ where: { empresaId: id }, data: { padreId: null } });
    await db.almacen.deleteMany({ where: { empresaId: id } });
    await db.obra.deleteMany({ where: { empresaId: id } });
    await db.empresa.delete({ where: { id } }).catch(() => {});
  }
  console.log(`limpieza: ${ids.size} empresa(s) de prueba eliminada(s)`);
  await db.$disconnect();
}
console.log(fallos ? `\n${fallos} FALLO(S)` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
