// Alta de empresas (onboarding): dueño de la plataforma, alta completa con su administrador, validaciones sin
// dejar nada a medias, suspender / reactivar, Primeros pasos, zonas y técnicos en lote. Empresas TEMPORALES.
// No imprime contraseñas ni tokens.
const P = import.meta.dir + "/../src/lib/";
const plataforma = await import(P + "server/plataforma.ts");
const guia = await import(P + "server/primeros-pasos.ts");
const lote = await import(P + "server/tecnicos-lote.ts");
const inv = await import(P + "server/inventario.ts");
const docs = await import(P + "server/documentos.ts");
const { crearSocio } = await import(P + "server/socios.ts");
const auth = await import(P + "server/auth.ts");
const { db } = await import(P + "db.ts");

const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string, status?: number) {
  try {
    await fn();
    ok(false, m + " (no falló)");
  } catch (e: any) {
    const bien = status === undefined || e.status === status;
    ok(bien, `${m} → "${e.message}"${bien ? "" : ` (código ${e.status}, se esperaba ${status})`}`);
  }
}

const sufijo = Date.now().toString(36).slice(-6);
const NOMBRE = `ZZ QA Alta ${sufijo}`;
const USUARIO = `qa.alta.${sufijo}`;
const base = 41_000_000 + Math.floor(Math.random() * 8_000_000);
const dni = (i: number) => String(base + i);
const creadas: string[] = [];

try {
  // ── Dueño de la plataforma ──
  const duena = (await db.empresa.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } }))!;
  const envAntes = process.env.PIRWA_PLATAFORMA;
  delete process.env.PIRWA_PLATAFORMA;
  const primerAdmin = (await db.usuario.findFirst({ where: { empresaId: duena.id, rol: "ADMIN", activo: true }, orderBy: { createdAt: "asc" }, select: { usuario: true } }))!.usuario;
  ok(await plataforma.esUsuarioPlataforma({ usuario: primerAdmin, rol: "ADMIN", empresaId: duena.id }), "sin PIRWA_PLATAFORMA: el primer administrador de la empresa más antigua es el dueño");
  ok(!(await plataforma.esUsuarioPlataforma({ usuario: "otro.admin.cualquiera", rol: "ADMIN", empresaId: duena.id })), "… otro administrador de esa empresa no");
  ok(!(await plataforma.esUsuarioPlataforma({ usuario: "cualquiera", rol: "SUPERVISOR", empresaId: duena.id })), "… logística de esa empresa no");

  // ── Alta completa ──
  const alta = await plataforma.crearEmpresaCompleta({
    empresa: { nombre: NOMBRE, ruc: "20-123456789" },
    proyecto: "  ",
    zonas: ["Almacén Norte QA", "  almacen   norte QA ", "Almacén Sur QA", "", "---"],
    admin: { nombre: "  Admin   QA ", usuario: ` QA.Alta.${sufijo} `, email: "" },
  });
  const empresaId = alta.empresa.id;
  creadas.push(empresaId);
  ok(alta.proyecto.nombre === "Proyecto principal", "sin nombre de proyecto → «Proyecto principal»");
  ok(alta.zonas.length === 2, "zonas repetidas (mayúsculas, tildes, espacios) o vacías se crean una sola vez");
  ok(alta.admin.usuario === USUARIO, "usuario del administrador en minúsculas y sin espacios");
  ok(typeof alta.passwordTemporal === "string" && alta.passwordTemporal.length >= 8, "devuelve la contraseña temporal (se muestra una sola vez)");
  const adminDb = (await db.usuario.findUnique({ where: { usuario: USUARIO } }))!;
  ok(adminDb?.rol === "ADMIN" && adminDb.empresaId === empresaId && adminDb.debeCambiarPassword && adminDb.nombre === "Admin QA", "administrador: rol ADMIN, nombre limpio y debe cambiar la contraseña");
  ok(!!adminDb && (await auth.verificarPassword(alta.passwordTemporal, adminDb.passwordHash)), "la contraseña temporal sirve para entrar");
  ok((await db.empresa.findUnique({ where: { id: empresaId } }))?.ruc === "20123456789", "RUC guardado solo con dígitos");
  const zonasDb = await db.almacen.findMany({ where: { empresaId }, include: { ubicaciones: true } });
  ok(zonasDb.length === 2 && zonasDb.every((a) => a.tipo === "PRINCIPAL" && !a.padreId && a.ubicaciones.length > 0), "zonas: almacenes principales con sus ubicaciones");
  const norte = zonasDb.find((a) => a.nombre === "Almacén Norte QA")!;
  const sur = zonasDb.find((a) => a.nombre === "Almacén Sur QA")!;

  ok(!(await plataforma.esUsuarioPlataforma({ usuario: USUARIO, rol: "ADMIN", empresaId })), "el administrador de una empresa cliente no es dueño de la plataforma");
  await falla(() => plataforma.exigirPlataforma({ usuario: USUARIO, rol: "ADMIN", empresaId }), "gestionar empresas desde una empresa cliente", 403);
  process.env.PIRWA_PLATAFORMA = " Qa.Dueno , otro";
  ok(await plataforma.esUsuarioPlataforma({ usuario: "qa.dueno", rol: "CONSULTA", empresaId }), "con PIRWA_PLATAFORMA manda la lista (sin importar mayúsculas ni espacios)");
  ok(!(await plataforma.esUsuarioPlataforma({ usuario: primerAdmin, rol: "ADMIN", empresaId: duena.id })), "con PIRWA_PLATAFORMA el administrador de la empresa más antigua ya no lo es");
  if (envAntes === undefined) delete process.env.PIRWA_PLATAFORMA; else process.env.PIRWA_PLATAFORMA = envAntes;

  // ── Validaciones: nada a medias ──
  const otraEmpresa = `ZZ QA Otra ${sufijo}`;
  const intento = (cambios: Record<string, unknown>) =>
    plataforma.crearEmpresaCompleta({ empresa: { nombre: otraEmpresa }, proyecto: "", zonas: ["Almacén QA"], admin: { nombre: "Otro QA", usuario: `qa.otra.${sufijo}` }, ...cambios } as any);
  await falla(() => intento({ admin: { nombre: "Otro QA", usuario: USUARIO } }), "usuario que ya existe en Pirwa", 409);
  await falla(() => intento({ admin: { nombre: "Otro QA", usuario: "ab" } }), "usuario muy corto");
  await falla(() => intento({ admin: { nombre: "Otro QA", usuario: "con espacio" } }), "usuario con espacios");
  await falla(() => intento({ admin: { nombre: "   ", usuario: `qa.otra.${sufijo}` } }), "administrador sin nombre");
  await falla(() => intento({ empresa: { nombre: otraEmpresa, ruc: "12345" } }), "RUC sin 11 dígitos");
  await falla(() => intento({ zonas: [" ", "---"] }), "sin almacenes de zona");
  await falla(() => intento({ zonas: Array.from({ length: 31 }, (_, i) => `Zona ${i}`) }), "más de 30 zonas");
  await falla(() => intento({ empresa: { nombre: `zz qa ALTA ${sufijo}` } }), "empresa con el mismo nombre (sin importar mayúsculas)", 409);
  ok((await db.empresa.count({ where: { nombre: otraEmpresa } })) === 0, "los intentos fallidos no dejan empresas a medias");
  ok(!(await db.usuario.findUnique({ where: { usuario: `qa.otra.${sufijo}` } })), "… ni usuarios sueltos");

  // ── Listado del dueño ──
  const lista = await plataforma.listarEmpresas();
  const fila = lista.find((e) => e.id === empresaId);
  ok(!!fila && fila.activo && !fila.duena && fila.usuarios === 1 && fila.almacenes === 2 && fila.tecnicos === 0 && fila.ultimoAcceso === null, "listado: la empresa nueva con 1 usuario, 2 almacenes, sin técnicos y sin accesos");
  ok(lista.filter((e) => e.duena).length === 1, "listado: marca una sola empresa como la del dueño");

  // ── Suspender y reactivar ──
  const token = crypto.randomUUID() + crypto.randomUUID();
  await db.sesion.create({ data: { tokenHash: auth.hashToken(token), usuarioId: adminDb.id, expiresAt: new Date(Date.now() + 3_600_000) } });
  const enSesion = await auth.usuarioDeToken(token);
  ok(enSesion?.empresaId === empresaId && enSesion.esPlataforma === false, "sesión del administrador nuevo (sin permisos de dueño)");
  await plataforma.cambiarEstadoEmpresa(empresaId, false);
  ok((await db.empresa.findUnique({ where: { id: empresaId } }))?.activo === false, "suspender: la empresa queda inactiva");
  ok((await db.sesion.count({ where: { usuario: { empresaId } } })) === 0 && !(await auth.usuarioDeToken(token)), "suspender: se cierran sus sesiones");
  await falla(() => auth.login(USUARIO, alta.passwordTemporal, new Request("http://localhost/api/auth/login")), "entrar con una empresa suspendida", 403);
  await falla(() => plataforma.cambiarEstadoEmpresa(duena.id, false), "suspender la empresa del dueño");
  await plataforma.cambiarEstadoEmpresa(empresaId, true);
  ok((await db.empresa.findUnique({ where: { id: empresaId } }))?.activo === true, "reactivar");

  // ── Nuevo acceso del administrador (perdió la contraseña temporal o no le llegó el mensaje) ──
  await db.sesion.create({ data: { tokenHash: auth.hashToken(token), usuarioId: adminDb.id, expiresAt: new Date(Date.now() + 3_600_000) } });
  const acceso = await plataforma.nuevoAccesoAdmin(empresaId);
  const adminTras = await db.usuario.findUnique({ where: { id: adminDb.id } });
  ok(acceso.admin.usuario === USUARIO && acceso.passwordTemporal !== alta.passwordTemporal, "nuevo acceso: otra contraseña temporal para el mismo administrador");
  ok(!!adminTras && (await auth.verificarPassword(acceso.passwordTemporal, adminTras.passwordHash)) && !(await auth.verificarPassword(alta.passwordTemporal, adminTras.passwordHash)), "… la nueva sirve y la anterior ya no");
  ok(adminTras?.debeCambiarPassword === true && (await db.sesion.count({ where: { usuarioId: adminDb.id } })) === 0, "… debe cambiarla al entrar y se cierran sus sesiones");
  await falla(() => plataforma.nuevoAccesoAdmin(duena.id), "nuevo acceso desde aquí para la empresa del dueño");
  await falla(() => plataforma.nuevoAccesoAdmin("no-existe"), "nuevo acceso para una empresa que no existe", 404);

  // ── Primeros pasos ──
  const sesion = (rol: string, id: string) => ({ id, nombre: "Admin QA", usuario: USUARIO, email: null, rol, empresaId, empresaNombre: NOMBRE, almacenId: null, almacenNombre: null, debeCambiarPassword: false }) as any;
  const admin = sesion("ADMIN", adminDb.id), sup = sesion("SUPERVISOR", "qa-sup"), alm = sesion("ALMACENERO", "qa-alm");
  let r = await guia.primerosPasos(admin);
  const paso = (id: string) => r.pasos.find((p: { id: string }) => p.id === id)!;
  ok(r.total === 6 && r.listos === 1 && paso("zonas").hecho && !paso("operador").hecho && !paso("productos").hecho && !paso("recepcion").hecho, `empresa recién creada: ${r.listos} de ${r.total} (solo las zonas del alta)`);
  ok(r.obras.length === 1 && r.obras[0].zonas.length === 2, "… con su proyecto y sus 2 zonas");
  ok(!!paso("equipo").opcional && !paso("equipo").hecho, "«Tu equipo» es opcional y no cuenta en el total");
  ok(paso("tecnicos").estado === "Sin técnicos" && paso("usuarios").estado === "Sin técnicos con almacén", "sin técnicos todavía");
  ok((await guia.primerosPasos(sup)).total === 6, "logística también ve los primeros pasos");
  await falla(() => guia.primerosPasos(alm), "el almacenero no ve los primeros pasos", 403);

  // Zonas desde la guía
  const z = await guia.crearZonas(admin, r.obras[0].id, ["Almacén Centro QA", " almacen centro QA", "Almacén Norte QA"]);
  ok(z.creados.length === 1 && z.errores.length === 1, `crear zonas: crea las nuevas y avisa de la que ya existe (${z.errores[0] ?? ""})`);
  await falla(() => guia.crearZonas(sup, r.obras[0].id, ["Otra QA"]), "logística no crea almacenes", 403);
  await falla(() => guia.crearZonas(admin, r.obras[0].id, ["  ", "--"]), "crear zonas sin nombres");
  const ajena = await inv.crearEmpresa({ nombre: `ZZ QA Ajena ${sufijo}` });
  creadas.push(ajena.id);
  const obraAjena = await inv.crearObra({ empresaId: ajena.id, nombre: "Proyecto ajeno QA" });
  await falla(() => plataforma.nuevoAccesoAdmin(ajena.id), "nuevo acceso a una empresa sin administrador", 404);
  const intruso = await guia.crearZonas(admin, obraAjena.id, ["Zona intrusa QA"]);
  ok(intruso.creados.length === 0 && (await db.almacen.count({ where: { obraId: obraAjena.id } })) === 0, "no se pueden crear zonas en el proyecto de otra empresa");

  // Operador y productos
  await crearSocio(empresaId, { nombre: "Operador QA", categoria: "CLIENTE" });
  const cable = await inv.crearProducto({ empresaId, sku: "QA-CAB", nombre: "Cable QA" });
  r = await guia.primerosPasos(admin);
  ok(paso("operador").hecho && paso("operador").estado.includes("Operador QA") && paso("productos").hecho, "operador y productos registrados → pasos hechos");

  // ── Técnicos en lote (alta de los que no existen) ──
  const filas = [
    { tecnico: "Quispe Mamani Juan QA", dni: dni(1), zona: "Almacén Norte QA" },
    { tecnico: "Huaman Rojas Ana QA", dni: dni(2), zona: "almacen sur qa" },
    { tecnico: "Torres Diaz Luis QA", dni: dni(1), zona: "Almacén Sur QA" },
    { tecnico: "Solo" },
    { tecnico: "Perez Lopez Carla QA", dni: "123" },
    { tecnico: "Ramos Vega Pedro QA", dni: dni(4), zona: "Almacén Marte QA" },
    { tecnico: "quispe  mamani juan qa", dni: dni(5), zona: "Almacén Norte QA" },
    { tecnico: "Castro Ruiz Elena QA", dni: dni(6) },
  ];
  const esperado = ["crea", "crea", "dni_repetido", "no_encontrado", "dni_invalido", "zona_no_encontrada", "repetido", "crea"];
  const rev = await lote.completarTecnicos(admin, filas, false, true);
  const estados = rev.resultados.map((x: { estado: string }) => x.estado);
  ok(estados.join() === esperado.join(), `revisión fila por fila: ${estados.join(", ")}`);
  ok(rev.porActualizar === 3 && rev.actualizados === 0 && (await db.persona.count({ where: { empresaId } })) === 0, "revisar no guarda nada");
  const sinAlta = await lote.completarTecnicos(admin, filas.slice(0, 1), false, false);
  ok(sinAlta.resultados[0].estado === "no_encontrado", "sin «dar de alta» los técnicos nuevos no se crean");
  await falla(() => lote.completarTecnicos(sup, filas, false, true), "logística no carga técnicos en lote", 403);
  const guardado = await lote.completarTecnicos(admin, filas, true, true);
  ok(guardado.actualizados === 3 && guardado.nuevos === 3, "guardar: 3 técnicos dados de alta");
  const personas = await db.persona.findMany({ where: { empresaId }, include: { almacen: true } });
  const juan = personas.find((p) => p.nombre === "Quispe Mamani Juan QA");
  const ana = personas.find((p) => p.nombre === "Huaman Rojas Ana QA");
  const elena = personas.find((p) => p.nombre === "Castro Ruiz Elena QA");
  ok(juan?.documento === dni(1) && juan.almacen?.padreId === norte.id && juan.almacen.obraId === norte.obraId, "Juan: con su DNI y su almacén móvil en la zona Norte");
  ok(ana?.almacen?.padreId === sur.id, "Ana: zona escrita en minúsculas y sin tilde → zona Sur");
  ok(!!elena && !elena.almacenId && elena.documento === dni(6), "Elena (sin zona): creada con su DNI, todavía sin almacén");
  r = await guia.primerosPasos(admin);
  ok(!paso("tecnicos").hecho && paso("tecnicos").estado === "3 técnicos · 1 sin almacén", `técnicos: falta el almacén de Elena («${paso("tecnicos").estado}»)`);

  const cambio = await lote.completarTecnicos(admin, [{ tecnico: dni(1), zona: "Almacén Norte QA" }, { tecnico: "Huaman Rojas Ana QA", zona: "Almacén Norte QA" }], true, true);
  ok(cambio.resultados[0].estado === "sin_cambios" && cambio.resultados[1].estado === "actualiza", "por DNI se encuentra al técnico; cambiar de zona lo actualiza");
  ok((await db.almacen.findUnique({ where: { id: ana!.almacenId! } }))?.padreId === norte.id, "Ana ahora depende de la zona Norte");
  await inv.crearAlmacenTecnico({ empresaId, personaId: elena!.id, obraId: sur.obraId, padreId: sur.id });
  r = await guia.primerosPasos(admin);
  ok(paso("tecnicos").hecho && paso("tecnicos").estado === "3 técnicos", "técnicos: todos con almacén y zona → paso hecho");
  ok(!paso("usuarios").hecho && paso("usuarios").estado === "0 de 3 técnicos con usuario", "usuarios: 0 de 3");

  // ── Usuarios de técnicos en lote ──
  const propuesta = await lote.crearUsuariosTecnicos(admin, false);
  ok(propuesta.propuesta.length === 3 && propuesta.propuesta.every((p: { usuario: string }) => /^\d{8}$/.test(p.usuario)) && propuesta.creados.length === 0, "usuarios: propone 3 (usuario = DNI) sin crear nada");
  await falla(() => lote.crearUsuariosTecnicos(sup, false), "logística no crea usuarios en lote", 403);
  const usuarios = await lote.crearUsuariosTecnicos(admin, true);
  ok(usuarios.creados.length === 3 && usuarios.creados.every((c: { password: string }) => c.password.length >= 8), "usuarios: 3 creados con contraseña temporal");
  ok((await db.usuario.count({ where: { empresaId, rol: "TECNICO", debeCambiarPassword: true, almacenId: { not: null } } })) === 3, "… con su almacén y deben cambiar la contraseña al entrar");
  ok((await lote.crearUsuariosTecnicos(admin, false)).propuesta.length === 0, "los que ya tienen usuario no se vuelven a proponer");
  r = await guia.primerosPasos(admin);
  ok(paso("usuarios").hecho, "usuarios: paso hecho");

  // ── Primera recepción → empresa lista ──
  const rec = await docs.crearDocumento({ empresaId, tipo: "ENTRADA", tipoOperacion: "COMPRA", documento: "GR-QA-1", almacenDestinoId: norte.id, items: [{ productoId: cable.id, cantidad: 10 }] });
  for (const a of ["revision", "aprobar", "validar"] as const) await docs.accionDocumento(rec.id, empresaId, a);
  r = await guia.primerosPasos(admin);
  ok(r.listos === r.total && paso("recepcion").hecho, `empresa lista para trabajar: ${r.listos} de ${r.total}`);

  // ── Numeración de documentos: la referencia es única en toda la base y cada empresa numera desde 1 ──
  const pref = (ref: string | null | undefined) => (ref ?? "").split("/")[0];
  const preparar = async (id: string, obraId: string, sku: string) => ({
    zona: await inv.crearAlmacen({ empresaId: id, obraId, nombre: `Almacén ${sku}`, tipo: "PRINCIPAL" }),
    prod: await inv.crearProducto({ empresaId: id, sku, nombre: `Producto ${sku}` }),
  });
  const recibir = (id: string, p: { zona: { id: string }; prod: { id: string } }, guia: string) =>
    docs.crearDocumento({ empresaId: id, tipo: "ENTRADA", tipoOperacion: "COMPRA", documento: guia, almacenDestinoId: p.zona.id, items: [{ productoId: p.prod.id, cantidad: 1 }] });
  const pa = await preparar(ajena.id, obraAjena.id, "QA-AJ");
  const recAjena = await recibir(ajena.id, pa, "GR-AJ-1");
  ok(pref(recAjena.referencia) !== pref(rec.referencia) && pref(recAjena.referencia).startsWith("ZZQ") && !!recAjena.referencia?.endsWith("/IN/00001"),
    `nombres que empiezan igual no comparten prefijo: ${rec.referencia} y ${recAjena.referencia}, cada una desde 1`);
  const rec2 = await recibir(empresaId, { zona: norte, prod: cable }, "GR-QA-2");
  ok(pref(rec2.referencia) === pref(rec.referencia) && !!rec2.referencia?.endsWith("/IN/00002"), `la empresa conserva su prefijo y su correlativo: ${rec2.referencia}`);
  // Dos empresas nuevas con el mismo comienzo crean su primer documento a la vez: ninguna falla y no se repiten
  const carreras = [];
  for (const letra of ["A", "B"]) {
    const e = await inv.crearEmpresa({ nombre: `ZZ QA Carrera ${letra} ${sufijo}` });
    creadas.push(e.id);
    const o = await inv.crearObra({ empresaId: e.id, nombre: "Proyecto carrera QA" });
    carreras.push({ id: e.id, p: await preparar(e.id, o.id, `QA-C${letra}`) });
  }
  const simultaneos = await Promise.all(carreras.map((c) => recibir(c.id, c.p, "GR-C-1")));
  const prefijos = simultaneos.map((d) => pref(d.referencia));
  ok(new Set([...prefijos, pref(rec.referencia), pref(recAjena.referencia)]).size === 4 && simultaneos.every((d) => d.referencia?.endsWith("/IN/00001")),
    `primeros documentos a la vez en dos empresas nuevas: ${simultaneos.map((d) => d.referencia).join(" y ")}`);
} finally {
  // Borra las empresas de esta corrida (también las que hubiera dejado un fallo a medias)
  const sobrantes = await db.empresa.findMany({ where: { nombre: { startsWith: "ZZ QA", endsWith: sufijo } }, select: { id: true } });
  for (const id of new Set([...creadas, ...sobrantes.map((e) => e.id)])) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId: id } } });
    await db.movimiento.deleteMany({ where: { empresaId: id } });
    await db.equipo.deleteMany({ where: { empresaId: id } });
    await db.stock.deleteMany({ where: { almacen: { empresaId: id } } });
    await db.producto.deleteMany({ where: { empresaId: id } });
    await db.usuario.deleteMany({ where: { empresaId: id } }); // sus sesiones se borran en cascada
    await db.socio.deleteMany({ where: { empresaId: id } });
    await db.persona.updateMany({ where: { empresaId: id }, data: { almacenId: null } });
    await db.persona.deleteMany({ where: { empresaId: id } });
    await db.ubicacion.deleteMany({ where: { empresaId: id } });
    await db.almacen.updateMany({ where: { empresaId: id }, data: { padreId: null } });
    await db.almacen.deleteMany({ where: { empresaId: id } });
    await db.obra.deleteMany({ where: { empresaId: id } });
    await db.empresa.delete({ where: { id } }).catch(() => {});
  }
  console.log(`limpieza: ${new Set([...creadas, ...sobrantes.map((e) => e.id)]).size} empresa(s) de prueba eliminada(s)`);
  await db.$disconnect();
}
