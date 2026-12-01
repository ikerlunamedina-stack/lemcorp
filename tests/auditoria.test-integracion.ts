// Historial de cambios: se registra, cada empresa ve solo el suyo, filtros y permisos. Empresas TEMPORALES.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const aud = await import(P + "server/auditoria.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string, status?: number) {
  try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(status === undefined || e.status === status, `${m} → "${e.message}"`); }
}
const sufijo = Date.now().toString(36).slice(-6);
const empresas: string[] = [];
try {
  const a = await inv.crearEmpresa({ nombre: `ZZ QA Historial ${sufijo}` }); empresas.push(a.id);
  const b = await inv.crearEmpresa({ nombre: `ZZ QA Historial Otra ${sufijo}` }); empresas.push(b.id);
  const s = (empresaId: string, rol: string, nombre = "QA") => ({ id: `qa-${rol}`, nombre, usuario: "qa", email: null, rol, empresaId, empresaNombre: "QA", almacenId: null, almacenNombre: null, debeCambiarPassword: false }) as any;
  const adminA = s(a.id, "ADMIN", "Ana Admin"), supA = s(a.id, "SUPERVISOR"), almA = s(a.id, "ALMACENERO"), adminB = s(b.id, "ADMIN", "Beto Admin");

  await aud.registrar(adminA, "Creó", "Recepción", { id: "doc1", ref: "ZZQ/IN/00001" });
  await aud.registrar(adminA, "Validó", "Recepción", { id: "doc1", ref: "ZZQ/IN/00001" });
  await aud.registrar(adminA, "Invitó", "Usuario", { ref: "Carlos", detalle: "x".repeat(900) });
  await aud.registrar(adminB, "Creó", "Producto", { ref: "B-1" });
  const lista = await aud.listarAuditoria(adminA, {});
  ok(lista.length === 3 && lista.every((r) => r.usuario === "Ana Admin"), "la empresa A ve solo sus 3 registros (no los de B)");
  ok(lista[0].accion === "Invitó" && lista[0].detalle?.length === 500, "más reciente primero; el detalle largo se recorta");
  ok((await aud.listarAuditoria(adminB, {})).length === 1, "la empresa B ve solo el suyo");
  ok((await aud.listarAuditoria(adminA, { entidad: "Recepción" })).length === 2, "filtro por tipo");
  ok((await aud.listarAuditoria(adminA, { desde: new Date(Date.now() + 60_000) })).length === 0, "filtro por fecha");
  ok((await aud.listarAuditoria(supA, {})).length === 3, "logística también lo ve");
  await falla(() => aud.listarAuditoria(almA, {}), "el almacenero no ve el historial", 403);
  // registrar nunca rompe la operación aunque falle (dato inválido)
  await aud.registrar({ id: "qa-x", nombre: "QA", empresaId: a.id }, "Prueba", "X", { ref: null });
  ok(true, "registrar no lanza errores");
} finally {
  for (const id of empresas) {
    await db.auditoria.deleteMany({ where: { empresaId: id } });
    await db.empresa.delete({ where: { id } }).catch(() => {});
  }
  console.log(`limpieza: ${empresas.length} empresa(s) de prueba eliminada(s)`);
  await db.$disconnect();
}
