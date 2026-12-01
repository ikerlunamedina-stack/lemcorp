// Bloc de notas y horario personales (inicio del técnico): cada usuario ve y cambia solo lo suyo, validaciones,
// orden, borrado en cascada con el usuario y precio en el stock por almacén (para el valor de su stock). Empresa TEMPORAL.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const personal = await import(P + "server/personal.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string, status?: number) {
  try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(status === undefined || e.status === status, `${m} → "${e.message}"`); }
}
const sufijo = Date.now().toString(36).slice(-6);
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: `ZZ QA Personal ${sufijo}` }); empresaId = emp.id;
  const crearU = (nombre: string) => db.usuario.create({ data: { empresaId, nombre, usuario: `qa.${nombre.toLowerCase()}.${sufijo}`, passwordHash: "x", rol: "TECNICO", debeCambiarPassword: false } });
  const a = await crearU("Ana"), b = await crearU("Beto");
  const A = { id: a.id, empresaId }, B = { id: b.id, empresaId };

  // ── Notas ──
  const n1 = await personal.crearNota(A, "  Llevar escalera  ");
  const n2 = await personal.crearNota(A, "Código del edificio: 1234\nPiso 3");
  ok(n1.texto === "Llevar escalera" && !n1.fijada, "nota creada (texto limpio, sin fijar)");
  await personal.cambiarNota(A, n1.id, { fijada: true });
  let notas = await personal.listarNotas(A);
  ok(notas.length === 2 && notas[0].id === n1.id && notas[1].texto.includes("\n"), "fijadas primero y se conservan los saltos de línea");
  ok((await personal.listarNotas(B)).length === 0, "otro usuario no ve las notas ajenas");
  await falla(() => personal.cambiarNota(B, n1.id, { texto: "hackeo" }), "otro usuario no edita una nota ajena", 404);
  await falla(() => personal.borrarNota(B, n2.id), "otro usuario no borra una nota ajena", 404);
  await falla(() => personal.crearNota(A, "   "), "nota vacía");
  await falla(() => personal.crearNota(A, "x".repeat(2001)), "nota de más de 2000 caracteres");
  await personal.cambiarNota(A, n2.id, { texto: "Código 5678" });
  await personal.borrarNota(A, n1.id);
  notas = await personal.listarNotas(A);
  ok(notas.length === 1 && notas[0].texto === "Código 5678", "editar y borrar las propias");

  // ── Horario ──
  const act = await personal.crearActividad(A, { titulo: " Recojo  de material ", dias: [6, 1, 2, 3, 4, 5, 5], horaInicio: "08:00", horaFin: "08:30" });
  ok(act.titulo === "Recojo de material" && act.dias.join() === "1,2,3,4,5,6" && act.alarma, "actividad creada: días sin repetir y ordenados, alarma por defecto");
  await personal.crearActividad(A, { titulo: "Almuerzo", dias: [1], horaInicio: "13:00", alarma: false });
  await personal.crearActividad(A, { titulo: "Salida a campo", dias: [1], horaInicio: "07:30" });
  const lista = await personal.listarActividades(A);
  ok(lista.map((x) => x.horaInicio).join() === "07:30,08:00,13:00", "ordenadas por hora de inicio");
  await falla(() => personal.crearActividad(A, { titulo: "Sin días", dias: [], horaInicio: "09:00" }), "actividad sin días");
  await falla(() => personal.crearActividad(A, { titulo: "Hora mala", dias: [1], horaInicio: "25:00" }), "hora no válida");
  await falla(() => personal.crearActividad(A, { titulo: "Al revés", dias: [1], horaInicio: "10:00", horaFin: "09:00" }), "fin antes del inicio");
  await falla(() => personal.cambiarActividad(B, act.id, { titulo: "hackeo" }), "otro usuario no edita una actividad ajena", 404);
  ok((await personal.listarActividades(B)).length === 0, "otro usuario no ve el horario ajeno");
  const cambiada = await personal.cambiarActividad(A, act.id, { horaInicio: "08:15" });
  ok(cambiada.horaInicio === "08:15" && cambiada.horaFin === "08:30" && cambiada.titulo === "Recojo de material", "cambiar solo la hora conserva lo demás");
  await falla(() => personal.cambiarActividad(A, act.id, { horaInicio: "09:00" }), "al cambiar se vuelve a validar (fin antes del inicio)");

  // ── Al borrar el usuario se borran sus notas y su horario ──
  await db.usuario.delete({ where: { id: a.id } });
  ok((await db.notaPersonal.count({ where: { usuarioId: a.id } })) === 0 && (await db.actividadPersonal.count({ where: { usuarioId: a.id } })) === 0, "borrado en cascada con el usuario");

  // ── Precio en el stock por almacén (valor del stock del técnico) ──
  const obra = await inv.crearObra({ empresaId, nombre: "Proyecto QA" });
  const alm = await inv.crearAlmacen({ empresaId, obraId: obra.id, nombre: "Almacén QA", tipo: "PRINCIPAL" });
  const prod = await inv.crearProducto({ empresaId, sku: "QA-P", nombre: "Producto QA", precio: 12.5 });
  await inv.registrarMovimiento({ empresaId, tipo: "ENTRADA", almacenDestinoId: alm.id, items: [{ productoId: prod.id, cantidad: 4 }] });
  const filas = await inv.stockPorAlmacen(alm.id);
  ok(filas.length === 1 && filas[0].precio === 12.5 && filas[0].cantidad * (filas[0].precio ?? 0) === 50, "el stock trae el precio: 4 × 12.50 = S/ 50");
} finally {
  if (empresaId) {
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await db.movimiento.deleteMany({ where: { empresaId } });
    await db.stock.deleteMany({ where: { almacen: { empresaId } } });
    await db.producto.deleteMany({ where: { empresaId } });
    await db.usuario.deleteMany({ where: { empresaId } });
    await db.ubicacion.deleteMany({ where: { empresaId } });
    await db.almacen.deleteMany({ where: { empresaId } });
    await db.obra.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } });
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
