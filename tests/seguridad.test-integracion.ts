// Panel de Seguridad: cada empresa ve solo sus sesiones y cuentas, cerrar sesiones, desbloquear y permisos. Empresas TEMPORALES.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const seg = await import(P + "server/seguridad.ts");
const { db } = await import(P + "db.ts");
const { problemaPassword } = await import(P + "auth-shared.ts");
const integ = await import(P + "server/integridad.ts");
const resp = await import(P + "server/respaldo.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string, status?: number) {
  try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(status === undefined || e.status === status, `${m} → "${e.message}"`); }
}
const sufijo = Date.now().toString(36).slice(-6);
const empresas: string[] = [];
try {
  const a = await inv.crearEmpresa({ nombre: `ZZ QA Seguridad ${sufijo}` }); empresas.push(a.id);
  const b = await inv.crearEmpresa({ nombre: `ZZ QA Seguridad Otra ${sufijo}` }); empresas.push(b.id);
  const crear = (empresaId: string, n: string, extra: Record<string, unknown> = {}) =>
    db.usuario.create({ data: { empresaId, nombre: `QA ${n}`, usuario: `qa.seg.${n}.${sufijo}`, passwordHash: "x", debeCambiarPassword: false, ultimoAcceso: new Date(), ...extra } });
  const uAdmin = await crear(a.id, "admin", { rol: "ADMIN" });
  const uAlm = await crear(a.id, "alm", { rol: "ALMACENERO", intentosFallidos: 5, bloqueadoHasta: new Date(Date.now() + 15 * 60_000) });
  await crear(a.id, "invitado", { debeCambiarPassword: true, ultimoAcceso: null });
  await crear(a.id, "viejo", { ultimoAcceso: new Date(Date.now() - 45 * 86_400_000) });
  const uB = await crear(b.id, "otro", { rol: "ADMIN" });
  const sesion = (usuarioId: string, ua: string) => db.sesion.create({ data: { usuarioId, tokenHash: `qa-${crypto.randomUUID()}`, expiresAt: new Date(Date.now() + 86_400_000), ip: "203.0.113.7", userAgent: ua } });
  const s1 = await sesion(uAlm.id, "Mozilla/5.0 (Linux; Android 14; SM-A54) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36");
  await sesion(uAlm.id, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0");
  await sesion(uAdmin.id, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1");
  const sB = await sesion(uB.id, "curl/8.0");
  await db.auditoria.create({ data: { empresaId: a.id, usuario: uAlm.usuario, accion: "Intento fallido de entrada", entidad: "Sesión", detalle: "203.0.113.7 · intento 1 de 5" } });
  await db.auditoria.create({ data: { empresaId: a.id, usuario: uAdmin.nombre, usuarioId: uAdmin.id, accion: "Inició sesión", entidad: "Sesión" } });
  await db.auditoria.create({ data: { empresaId: b.id, usuario: "x", accion: "Intento fallido de entrada", entidad: "Sesión" } });

  const s = (u: { id: string; nombre: string; rol: string; empresaId: string }) => ({ id: u.id, nombre: u.nombre, usuario: "qa", email: null, rol: u.rol, empresaId: u.empresaId, empresaNombre: "QA", almacenId: null, almacenNombre: null, debeCambiarPassword: false }) as any;
  const admin = s(uAdmin), alm = s(uAlm), adminB = s(uB);

  const p = await seg.panelSeguridad(admin);
  ok(p.resumen.sesiones === 3 && p.sesiones.every((x: any) => x.usuario.startsWith("QA ")) && !p.sesiones.some((x: any) => x.id === sB.id), "ve las 3 sesiones de su empresa (no la de la otra)");
  ok(p.sesiones.some((x: any) => x.dispositivo === "Celular Android · Chrome") && p.sesiones.some((x: any) => x.dispositivo === "Windows · Edge") && p.sesiones.some((x: any) => x.dispositivo === "iPhone/iPad · Safari"), "reconoce el equipo (celular Android, Windows con Edge, iPhone)");
  ok(p.sesiones.find((x: any) => x.usuarioId === uAdmin.id)?.actual === true, "marca su propia sesión");
  ok(p.resumen.fallidos30 === 1 && p.resumen.entradas7 === 1, "cuenta solo los intentos fallidos y entradas de su empresa");
  ok(p.resumen.bloqueados === 1 && p.bloqueados[0].id === uAlm.id, "detecta la cuenta bloqueada");
  ok(p.pendientes.length === 1 && p.pendientes[0].nombre === "QA invitado", "detecta la invitación sin usar");
  ok(p.sinEntrar.length === 1 && p.sinEntrar[0].nombre === "QA viejo", "detecta la cuenta sin entrar hace +30 días");

  await falla(() => seg.panelSeguridad(alm), "el almacenero no ve el panel", 403);
  await falla(() => seg.cerrarSesion(adminB, s1.id), "otra empresa no puede cerrar sus sesiones", 404);
  await falla(() => seg.desbloquear(adminB, uAlm.id), "otra empresa no puede desbloquear a sus usuarios", 404);

  await seg.cerrarSesion(admin, s1.id);
  ok(!(await db.sesion.findUnique({ where: { id: s1.id } })), "cierra una sesión");
  ok((await seg.cerrarSesionesDe(admin, uAlm.id)) === 1 && (await db.sesion.count({ where: { usuarioId: uAlm.id } })) === 0, "cierra todas las sesiones de un usuario");
  await seg.desbloquear(admin, uAlm.id);
  const d = await db.usuario.findUnique({ where: { id: uAlm.id } });
  ok(!d?.bloqueadoHasta && d?.intentosFallidos === 0, "desbloquea la cuenta");
  const hist = await db.auditoria.findMany({ where: { empresaId: a.id, entidad: "Seguridad" } });
  ok(hist.length >= 3, `las acciones quedan en el historial (${hist.map((h) => h.accion).join(", ")})`);
  ok(!!(await db.sesion.findUnique({ where: { id: sB.id } })), "la sesión de la otra empresa sigue intacta");
  // Emergencia: cierra las sesiones de todos menos las del administrador (y no toca otras empresas)
  await sesion(uAlm.id, "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0");
  await sesion(uAlm.id, "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0");
  const cerradas = await seg.cerrarSesionesEmpresa(admin);
  ok(cerradas === 2 && (await db.sesion.count({ where: { usuarioId: uAlm.id } })) === 0, `emergencia: ${cerradas} sesiones de otros usuarios cerradas`);
  ok((await db.sesion.count({ where: { usuarioId: uAdmin.id } })) === 1, "emergencia: la sesión del administrador sigue abierta");
  ok(!!(await db.sesion.findUnique({ where: { id: sB.id } })), "emergencia: la otra empresa no se toca");
  await falla(() => seg.cerrarSesionesEmpresa(alm), "emergencia: solo el administrador", 403);

  // Integridad (solo lee) y copia de seguridad (sin contraseñas, solo su empresa)
  const ver = await integ.verificarIntegridad(admin);
  ok(ver.chequeos.length >= 8 && ver.chequeos.filter((c: any) => c.grave).every((c: any) => c.n === 0), `integridad: ${ver.chequeos.length} comprobaciones, sin problemas graves en una empresa nueva`);
  await falla(() => integ.verificarIntegridad(alm), "integridad: solo el administrador", 403);
  const copia = await resp.respaldoEmpresa(admin);
  const texto = JSON.stringify(copia);
  ok(copia.formato === "pirwa-respaldo-v1" && copia.usuarios.length === 4 && copia.usuarios.every((x: any) => x.empresaId === undefined || x.empresaId === a.id), `copia de seguridad: ${copia.usuarios.length} usuarios de su empresa`);
  ok(!texto.includes("passwordHash") && !texto.includes("tokenHash") && !texto.includes(uB.id), "copia de seguridad: sin contraseñas, sin sesiones y sin datos de otra empresa");
  await falla(() => resp.respaldoEmpresa(alm), "copia de seguridad: solo el administrador", 403);

  // Regla de contraseñas
  ok(problemaPassword("12345678") !== null && problemaPassword("Abc12345") !== null, "contraseña de menos de 10 caracteres: rechazada");
  ok(problemaPassword("Password2024") !== null && problemaPassword("Pirwa123456") !== null && problemaPassword("ab12345678") !== null, "contraseñas comunes o casi solo números: rechazadas");
  ok(problemaPassword("ariasvera2026", "ariasvera") !== null, "contraseña con el nombre de usuario: rechazada");
  ok(problemaPassword("Ruta-Norte-2026") === null && problemaPassword("Mi casa azul 77") === null, "contraseñas buenas: aceptadas");
} finally {
  for (const id of empresas) {
    await db.usuario.deleteMany({ where: { empresaId: id } }); // sus sesiones se borran en cascada
    await db.auditoria.deleteMany({ where: { empresaId: id } });
    await db.eventoSistema.deleteMany({ where: { empresaId: id } });
    await db.empresa.delete({ where: { id } }).catch(() => {});
  }
  console.log(`limpieza: ${empresas.length} empresa(s) de prueba eliminada(s)`);
  await db.$disconnect();
}
