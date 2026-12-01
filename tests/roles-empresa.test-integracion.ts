// Roles a medida e invitaciones: crear/editar/borrar roles, usuarios con rol a medida (su rol base manda en lo que
// puede hacer), pantallas permitidas en la sesión, reglas de rutas y de documentos, correo único. Empresas TEMPORALES.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const roles = await import(P + "server/roles.ts");
const usuarios = await import(P + "server/usuarios.ts");
const auth = await import(P + "server/auth.ts");
const shared = await import(P + "auth-shared.ts");
const { exigirModuloDocumento } = await import(import.meta.dir + "/../src/app/api/v1/documentos/esquema.ts");
const { mensajeInvitacion } = await import(P + "invitacion.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => unknown, m: string, status?: number) {
  try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(status === undefined || e.status === status, `${m} → "${e.message}"`); }
}
const sufijo = Date.now().toString(36).slice(-6);
const empresas: string[] = [];
try {
  const e1 = await inv.crearEmpresa({ nombre: `ZZ QA Roles ${sufijo}` }); empresas.push(e1.id);
  const e2 = await inv.crearEmpresa({ nombre: `ZZ QA Roles Otra ${sufijo}` }); empresas.push(e2.id);
  const sesion = (empresaId: string, rol = "ADMIN") => ({ id: `qa-${rol}`, nombre: "QA", usuario: "qa", email: null, rol, empresaId, empresaNombre: "QA", almacenId: null, almacenNombre: null, debeCambiarPassword: false }) as any;
  const admin = sesion(e1.id), admin2 = sesion(e2.id), sup = sesion(e1.id, "SUPERVISOR");

  // ── Roles ──
  await falla(() => roles.crearRol(sup, { nombre: "X", base: "CONSULTA", modulos: ["stock"] }), "solo el administrador crea roles", 403);
  await falla(() => roles.crearRol(admin, { nombre: "Sin pantallas", base: "CONSULTA", modulos: ["no-existe"] }), "rol sin pantallas válidas");
  await falla(() => roles.crearRol(admin, { nombre: "Jefe", base: "ADMIN" as any, modulos: ["stock"] }), "un rol a medida no puede tener base administrador");
  const analista = await roles.crearRol(admin, { nombre: "  Analista de logística  Perú ", base: "SUPERVISOR", modulos: ["stock", "recepciones", "transferencias", "recepciones"] });
  ok(analista.nombre === "Analista de logística Perú" && analista.modulos.join() === "recepciones,transferencias,stock", "rol creado: nombre limpio y pantallas sin repetir, en orden del menú");
  await falla(() => roles.crearRol(admin, { nombre: "analista de logistica peru", base: "CONSULTA", modulos: ["stock"] }), "nombre repetido (sin importar mayúsculas ni tildes)", 409);
  ok((await roles.listarRoles(admin2)).length === 0, "otra empresa no ve los roles ajenos");
  await falla(() => roles.actualizarRol(admin2, analista.id, { nombre: "hackeo" }), "otra empresa no edita un rol ajeno", 404);

  // ── Invitar usuario con rol a medida ──
  const correo = `qa.analista.${sufijo}@ejemplo.com`;
  const r = await usuarios.crearUsuario(admin, { nombre: "Ana Analista", usuario: `qa.analista.${sufijo}`, rol: "CONSULTA", email: ` ${correo.toUpperCase()} `, rolEmpresaId: analista.id });
  ok(r.usuario.rol === "SUPERVISOR" && r.usuario.rolEmpresaId === analista.id && r.usuario.email === correo && r.passwordTemporal.length >= 8, "invitado con rol a medida: su rol base manda (Logística), correo en minúsculas, contraseña temporal");
  await falla(() => usuarios.crearUsuario(admin, { nombre: "Otro", usuario: `qa.otro.${sufijo}`, rol: "CONSULTA", email: correo }), "correo repetido (mismo aviso sea de tu empresa o de otra)", 409);
  await falla(() => usuarios.crearUsuario(admin, { nombre: "Otro", usuario: `qa.otro.${sufijo}`, rol: "CONSULTA", email: "no-es-correo" }), "correo no válido");
  await falla(() => usuarios.crearUsuario(admin2, { nombre: "Intruso", usuario: `qa.intruso.${sufijo}`, rol: "CONSULTA", rolEmpresaId: analista.id }), "otra empresa no usa un rol ajeno", 404);
  const texto = mensajeInvitacion({ nombre: "Ana Analista", empresa: "QA", usuario: r.usuario.usuario, email: correo, password: r.passwordTemporal, url: "https://pirwa.test", rol: analista.nombre });
  ok(texto.includes("https://pirwa.test/login") && texto.includes(r.passwordTemporal) && texto.includes("Analista de logística Perú") && texto.startsWith("Hola, Ana."), "mensaje de invitación con enlace, usuario, contraseña temporal y rol");

  // ── Sesión y reglas de pantallas ──
  const token = crypto.randomUUID() + crypto.randomUUID();
  await db.sesion.create({ data: { tokenHash: auth.hashToken(token), usuarioId: r.usuario.id, expiresAt: new Date(Date.now() + 3_600_000) } });
  const s = await auth.usuarioDeToken(token);
  ok(s?.rolNombre === "Analista de logística Perú" && s?.modulos?.join() === "recepciones,transferencias,stock", "la sesión trae el rol a medida y sus pantallas");
  const permitida = (ruta: string) => shared.rutaPermitidaModulos(ruta, s!.modulos);
  ok(permitida("/recepciones") && permitida("/recepciones/abc") && permitida("/transferencias/nuevo") && permitida("/stock/xyz"), "abre sus pantallas (y sus subpáginas)");
  ok(!permitida("/salidas") && !permitida("/") && !permitida("/kardex") && !permitida("/api/v1/kardex") && !permitida("/api/v1/panel"), "no abre las demás ni sus APIs (tampoco el Inicio)");
  ok(permitida("/api/v1/productos") && permitida("/api/v1/avisos") && permitida("/cambiar-password"), "lo común (catálogos, avisos, sesión) queda libre");
  ok(shared.paginaInicial(s!.modulos) === "/recepciones", "sin Inicio, entra directo a su primera pantalla");
  ok(shared.rutaPermitidaModulos("/salidas", null), "sin rol a medida no se limita nada");
  await falla(() => exigirModuloDocumento(s!, "SALIDA"), "documento de una pantalla no permitida (salida)", 403);
  exigirModuloDocumento(s!, "ENTRADA");
  ok(true, "documento de su pantalla (recepción) permitido");

  // ── Editar el rol: sus usuarios cambian con él ──
  await roles.actualizarRol(admin, analista.id, { base: "CONSULTA", modulos: ["stock"] });
  ok((await db.usuario.findUnique({ where: { id: r.usuario.id } }))?.rol === "CONSULTA", "al cambiar el rol base, sus usuarios cambian con él");
  await falla(() => roles.actualizarRol(admin, analista.id, { base: "ALMACENERO" }), "pasar a almacenero exige que sus usuarios tengan almacén");
  await falla(() => roles.eliminarRol(admin, analista.id), "no se borra un rol que tienen usuarios activos");
  await usuarios.actualizarUsuario(admin, { id: r.usuario.id, rol: "CONSULTA" });
  ok((await db.usuario.findUnique({ where: { id: r.usuario.id } }))?.rolEmpresaId === null, "elegir un rol fijo quita el rol a medida");
  await roles.eliminarRol(admin, analista.id);
  ok((await db.rolEmpresa.count({ where: { id: analista.id } })) === 0, "rol borrado cuando nadie lo usa");

  // ── El administrador nunca queda limitado por un rol a medida ──
  const otroRol = await roles.crearRol(admin, { nombre: "Solo stock", base: "CONSULTA", modulos: ["stock"] });
  const adm = await db.usuario.create({ data: { empresaId: e1.id, nombre: "Admin QA", usuario: `qa.adm.${sufijo}`, passwordHash: "x", rol: "ADMIN", rolEmpresaId: otroRol.id, debeCambiarPassword: false } });
  const tok2 = crypto.randomUUID() + crypto.randomUUID();
  await db.sesion.create({ data: { tokenHash: auth.hashToken(tok2), usuarioId: adm.id, expiresAt: new Date(Date.now() + 3_600_000) } });
  ok((await auth.usuarioDeToken(tok2))?.modulos === null, "un administrador no queda limitado aunque tenga un rol a medida");
} finally {
  for (const id of empresas) {
    await db.usuario.deleteMany({ where: { empresaId: id } });
    await db.rolEmpresa.deleteMany({ where: { empresaId: id } });
    await db.empresa.delete({ where: { id } }).catch(() => {});
  }
  console.log(`limpieza: ${empresas.length} empresa(s) de prueba eliminada(s)`);
  await db.$disconnect();
}
