// Validar varios documentos a la vez: solo se validan los que están bien; los que tienen algo mal no se tocan.
// Crea y borra su propia empresa temporal. Ejecutar: bun run tests/validar-masivo.test-integracion.ts
import { db } from "@/lib/db";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { crearDocumento } from "@/lib/server/documentos";
import { revisarMasivo, validarMasivo } from "@/lib/server/validar-masivo";

let fallos = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}`); if (!cond) fallos++; };

async function main() {
  const sufijo = Date.now().toString(36);
  const empresa = await db.empresa.create({ data: { nombre: `PRUEBA MASIVO ${sufijo}`, nombreNorm: `PRUEBA MASIVO ${sufijo}` } });
  const e = empresa.id;
  try {
    const obra = await db.obra.create({ data: { empresaId: e, nombre: "Obra", nombreNorm: "OBRA" } });
    const alm = async (nombre: string, codigo: string, padreId?: string) => {
      const a = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre, nombreNorm: nombre, codigo, tipo: padreId ? "CONTRATISTA" : "PRINCIPAL", padreId } });
      const u = await db.ubicacion.create({ data: { empresaId: e, almacenId: a.id, codigo: "STOCK", ruta: `${codigo}/STOCK`, principal: true } });
      return { a, u };
    };
    const norte = await alm("NORTE", "NOR"), sur = await alm("SUR", "SUR"), tec = await alm("TEC JUAN", "TJU", norte.a.id);
    await db.usuario.create({ data: { empresaId: e, nombre: "Juan", usuario: `juan.${sufijo}`, passwordHash: "x", rol: "TECNICO", almacenId: tec.a.id } });
    const control = await db.producto.create({ data: { empresaId: e, sku: "C1", nombre: "CONTROL" } });
    const router = await db.producto.create({ data: { empresaId: e, sku: "R1", nombre: "ROUTER", requiereSerie: true } });
    await db.stock.create({ data: { ubicacionId: norte.u.id, almacenId: norte.a.id, productoId: control.id, cantidad: 5 } });
    await db.stock.create({ data: { ubicacionId: sur.u.id, almacenId: sur.a.id, productoId: router.id, cantidad: 1 } });
    await db.equipo.create({ data: { empresaId: e, productoId: router.id, serie: "RS-1", modelo: "R", almacenId: sur.a.id, ubicacionId: sur.u.id } });

    const base = { empresaId: e, tipo: "TRANSFERENCIA" as const, tipoOperacion: "ENTRE_ALMACENES" as const, usuario: "Prueba" };
    const A = await crearDocumento({ ...base, almacenOrigenId: norte.a.id, almacenDestinoId: sur.a.id, documento: "G-1", items: [{ productoId: control.id, cantidad: 3 }] });
    const B = await crearDocumento({ ...base, almacenOrigenId: norte.a.id, almacenDestinoId: sur.a.id, documento: "G-2", items: [{ productoId: control.id, cantidad: 3 }] });
    const C = await crearDocumento({ ...base, almacenOrigenId: norte.a.id, almacenDestinoId: sur.a.id, items: [{ productoId: control.id, cantidad: 1 }] });
    const D = await crearDocumento({ ...base, almacenOrigenId: norte.a.id, almacenDestinoId: sur.a.id, documento: "G-4", items: [{ productoId: router.id, cantidad: 1, series: ["RS-1"] }] });
    const E = await crearDocumento({ ...base, tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: norte.a.id, almacenDestinoId: tec.a.id, documento: "G-5", items: [{ productoId: control.id, cantidad: 1 }] });
    const F = await crearDocumento({ ...base, almacenOrigenId: sur.a.id, almacenDestinoId: norte.a.id, documento: "G-6", items: [{ productoId: router.id, cantidad: 1, series: ["RS-1"] }] });

    const admin: UsuarioSesion = { id: "x", nombre: "Admin", usuario: "a", email: null, rol: "ADMIN", empresaId: e, empresaNombre: empresa.nombre, almacenId: null, almacenNombre: null, debeCambiarPassword: false };
    const ids = [A.id, B.id, C.id, D.id, E.id, F.id];
    const rev = await revisarMasivo(admin, "TRANSFERENCIA", ids);
    const de = (id: string) => rev.find((r) => r.id === id)!;
    ok(de(A.id).ok, "A (3 de 5) se puede validar");
    ok(!de(B.id).ok && /disponible/i.test(de(B.id).motivo ?? ""), `B no: junto con A no alcanza el stock (${de(B.id).motivo})`);
    ok(de(C.id).ok && de(C.id).guiaAuto, "C sin guía sí se puede: se le pondrá guía automática");
    ok(!de(D.id).ok && /serie|disponible/i.test(de(D.id).motivo ?? ""), `D no: el router no está en el origen (${de(D.id).motivo})`);
    ok(!de(E.id).ok && /confirma/i.test(de(E.id).motivo ?? ""), "E no: la entrega al técnico la confirma él");
    ok(de(F.id).ok, "F (router con su serie en el origen) se puede validar");
    const stockTrasRevisar = await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: norte.u.id, productoId: control.id } } });
    const estadosTrasRevisar = await db.movimiento.findMany({ where: { id: { in: ids } }, select: { estado: true } });
    ok(stockTrasRevisar?.cantidad === 5 && estadosTrasRevisar.every((m) => m.estado === "BORRADOR"), "revisar no cambia nada (stock y estados igual)");

    const alm2: UsuarioSesion = { ...admin, rol: "ALMACENERO", almacenId: norte.a.id, almacenNombre: "NORTE" };
    const revAlm = await revisarMasivo(alm2, "TRANSFERENCIA", [A.id]);
    ok(!revAlm[0].ok && /aprobar/i.test(revAlm[0].motivo ?? ""), "el almacenero no puede aprobar un borrador (falta aprobación)");

    const r = await validarMasivo(admin, "TRANSFERENCIA", ids);
    ok(r.validados.length === 3 && [A.id, C.id, F.id].every((id) => r.validados.includes(id)), "se validan solo A, C y F");
    const docC = await db.movimiento.findUnique({ where: { id: C.id } });
    ok(docC?.documento === "GR-000001" && docC.estado === "HECHO", `C quedó con guía automática GR-000001 (${docC?.documento})`);
    const est = new Map((await db.movimiento.findMany({ where: { id: { in: ids } }, select: { id: true, estado: true } })).map((m) => [m.id, m.estado]));
    ok(est.get(A.id) === "HECHO" && est.get(F.id) === "HECHO", "A y F quedan en Hecho");
    ok(!(await db.movimiento.findUnique({ where: { id: A.id } }))?.documento?.startsWith("GR-"), "A conserva su guía G-1");
    ok([B.id, D.id, E.id].every((id) => est.get(id) === "BORRADOR"), "los que tenían algo mal siguen en borrador, sin tocar");
    const sN = await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: norte.u.id, productoId: control.id } } });
    const sS = await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: sur.u.id, productoId: control.id } } });
    const eq = await db.equipo.findFirst({ where: { empresaId: e, serie: "RS-1" } });
    ok(sN?.cantidad === 1 && sS?.cantidad === 4 && eq?.almacenId === norte.a.id, "el stock y la serie se movieron bien");
    const r2 = await revisarMasivo(admin, "TRANSFERENCIA", [A.id]);
    ok(!r2[0].ok && /validado/.test(r2[0].motivo ?? ""), "un documento ya validado no se vuelve a validar");
  } finally {
    await db.auditoria.deleteMany({ where: { empresaId: e } }).catch(() => {});
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId: e } } });
    await db.movimiento.deleteMany({ where: { empresaId: e } });
    await db.equipo.deleteMany({ where: { empresaId: e } });
    await db.stock.deleteMany({ where: { almacen: { empresaId: e } } });
    await db.usuario.deleteMany({ where: { empresaId: e } });
    await db.ubicacion.deleteMany({ where: { empresaId: e } });
    await db.producto.deleteMany({ where: { empresaId: e } });
    await db.almacen.updateMany({ where: { empresaId: e }, data: { padreId: null } });
    await db.almacen.deleteMany({ where: { empresaId: e } });
    await db.obra.deleteMany({ where: { empresaId: e } });
    await db.empresa.delete({ where: { id: e } });
  }
  console.log(fallos ? `${fallos} FALLO(S)` : "Todo OK");
  process.exit(fallos ? 1 : 0);
}
void main();
