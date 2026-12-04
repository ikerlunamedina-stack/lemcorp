// Importar transferencias desde Excel: revisa contra el stock REAL (no contra el sistema anterior).
// Crea y borra su propia empresa temporal. Ejecutar: bun run tests/importar-transferencias.test-integracion.ts
import { db } from "@/lib/db";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { crearDesdeImportacion, crearFaltantes, revisarImportacion, type OperacionExcel } from "@/lib/server/importar-transferencias";

let fallos = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}`); if (!cond) fallos++; };

async function main() {
  const sufijo = Date.now().toString(36);
  const empresa = await db.empresa.create({ data: { nombre: `PRUEBA IMPORT ${sufijo}`, nombreNorm: `PRUEBA IMPORT ${sufijo}` } });
  const e = empresa.id;
  try {
    const obra = await db.obra.create({ data: { empresaId: e, nombre: "Obra", nombreNorm: "OBRA" } });
    const hub = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre: "HUB ALTAS - LIMA NORTE", nombreNorm: "HUB ALTAS LIMA NORTE", codigo: "HUBN", tipo: "PRINCIPAL" } });
    const otro = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre: "HUB SUR", nombreNorm: "HUB SUR", codigo: "HUBS", tipo: "PRINCIPAL" } });
    const tec = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre: "ALTAS - RODRIGUEZ", nombreNorm: "ALTAS RODRIGUEZ", codigo: "ROD", tipo: "CONTRATISTA", padreId: hub.id } });
    await db.persona.create({ data: { empresaId: e, nombre: "RODRIGUEZ MALCA JUAN", nombreNorm: "RODRIGUEZ MALCA JUAN", documento: "40000001", almacenId: tec.id } });
    const ub = async (a: { id: string; codigo: string | null }) => db.ubicacion.create({ data: { empresaId: e, almacenId: a.id, codigo: "STOCK", ruta: `${a.codigo}/STOCK`, principal: true } });
    const uHub = await ub(hub), uOtro = await ub(otro); await ub(tec);
    const router = await db.producto.create({ data: { empresaId: e, sku: "4071122", nombre: "ROUTER F6600P", requiereSerie: true } });
    const control = await db.producto.create({ data: { empresaId: e, sku: "1063890", nombre: "CONTROL REMOTO" } });
    await db.stock.create({ data: { ubicacionId: uHub.id, almacenId: hub.id, productoId: router.id, cantidad: 1 } });
    await db.stock.create({ data: { ubicacionId: uHub.id, almacenId: hub.id, productoId: control.id, cantidad: 10 } });
    await db.stock.create({ data: { ubicacionId: uOtro.id, almacenId: otro.id, productoId: router.id, cantidad: 1 } });
    await db.equipo.create({ data: { empresaId: e, productoId: router.id, serie: "SERIE-HUB-1", modelo: "F6600P", almacenId: hub.id, ubicacionId: uHub.id } });
    await db.equipo.create({ data: { empresaId: e, productoId: router.id, serie: "SERIE-SUR-1", modelo: "F6600P", almacenId: otro.id, ubicacionId: uOtro.id } });

    const u: UsuarioSesion = { id: "x", nombre: "Prueba", usuario: "prueba", email: null, rol: "ADMIN", empresaId: e, empresaNombre: empresa.nombre, almacenId: null, almacenNombre: null, debeCambiarPassword: false };
    const base = { flujo: "INT", tipoOperacion: "Consignación Entregada", almacenOrigen: "HUB ALTAS - LIMA NORTE", ubicacionOrigen: "", almacenDestino: "", ubicacionDestino: "", razonSocialDestino: "", rucDniDestino: "40000001", tecnico: "", guiaRemision: "T001-1", fechaTraslado: null, observaciones: "" };
    const ops: OperacionExcel[] = [
      { ...base, nOperacion: "C2/INT/1", items: [
        { sku: "1063890", producto: "CONTROL", cantidad: 4, series: [], requiereSerie: false },
        { sku: "4071122", producto: "ROUTER", cantidad: 1, series: ["SERIE-HUB-1"], requiereSerie: true },
        { sku: "4071122", producto: "ROUTER", cantidad: 1, series: ["5A544547DD197380"], requiereSerie: true },
        { sku: "4071122", producto: "ROUTER", cantidad: 1, series: ["SERIE-SUR-1"], requiereSerie: true },
      ] },
      { ...base, nOperacion: "C2/INT/2", items: [{ sku: "1063890", producto: "CONTROL", cantidad: 7, series: [], requiereSerie: false }] },
      { ...base, nOperacion: "C2/INT/3", almacenOrigen: "NO EXISTE", items: [{ sku: "1063890", producto: "CONTROL", cantidad: 1, series: [], requiereSerie: false }] },
      { ...base, nOperacion: "C2/INT/4", items: [{ sku: "999", producto: "X", cantidad: 1, series: [], requiereSerie: false }] },
    ];
    const { operaciones: r } = await revisarImportacion(u, ops);
    const [o1, o2, o3, o4] = r;
    ok(o1.destino?.id === tec.id, "destino encontrado por DNI del técnico");
    ok(o1.tipoOperacion === "CONSIGNACION_ENTREGADA", "tipo de operación reconocido");
    ok(o1.lineas[0].estado === "ok", "control remoto con stock: OK");
    ok(o1.lineas[1].estado === "ok", "router cuya serie está en el origen: OK");
    ok(o1.lineas[2].estado === "sin_stock", `router sin stock restante en el origen no pasa (${o1.lineas[2].estado})`);
    ok(o1.lineas[3].estado !== "ok", `router con serie de otro almacén no pasa (${o1.lineas[3].estado})`);
    ok(o1.lineasOk === 2 && !o1.error, "operación 1 se crea solo con 2 líneas");
    ok(o2.lineas[0].estado === "sin_stock", "se descuenta lo pedido por la operación anterior del mismo Excel (10 − 4 < 7)");
    ok(!!o2.error, "operación sin líneas válidas no se crea");
    ok(!!o3.error?.includes("origen"), "almacén de origen inexistente");
    ok(o4.lineas[0].estado === "producto_no_existe", "SKU inexistente");

    // Serie registrada pero no en el origen, aislada (sin stock agotado antes)
    const { operaciones: r2 } = await revisarImportacion(u, [{ ...base, nOperacion: "C2/INT/9", items: [{ sku: "4071122", producto: "R", cantidad: 1, series: ["SERIE-SUR-1"], requiereSerie: true }] }]);
    ok(r2[0].lineas[0].estado === "serie_otro_almacen", `serie en otro almacén (${r2[0].lineas[0].estado})`);
    const { operaciones: r3 } = await revisarImportacion(u, [{ ...base, nOperacion: "C2/INT/10", items: [{ sku: "4071122", producto: "R", cantidad: 1, series: ["NO-EXISTE"], requiereSerie: true }] }]);
    ok(r3[0].lineas[0].estado === "serie_no_existe", "serie no registrada");

    const c = await crearDesdeImportacion(u, ops);
    ok(c.creados.length === 1 && c.fallidos.length === 3, "se crea 1 transferencia; 3 no");
    const doc = await db.movimiento.findUnique({ where: { id: c.creados[0].id }, include: { items: true } });
    ok(doc?.estado === "BORRADOR" && doc.items.length === 2 && doc.numeroPedido === "C2/INT/1" && doc.documento === "T001-1", "en borrador, 2 líneas, con Nº de operación y guía");
    const stock = await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: uHub.id, productoId: router.id } } });
    ok(stock?.cantidad === 1, "el stock no se mueve hasta validar");
    const { operaciones: otraVez } = await revisarImportacion(u, [ops[0]]);
    ok(!!otraVez[0].error?.includes("Ya se importó"), "no deja importar la misma operación dos veces");

    const alm: UsuarioSesion = { ...u, rol: "ALMACENERO", almacenId: otro.id, almacenNombre: otro.nombre };
    const { operaciones: r4 } = await revisarImportacion(alm, [{ ...ops[1], nOperacion: "C2/INT/20" }]);
    ok(!!r4[0].error?.includes("tu almacén"), "el almacenero solo importa desde su almacén");

    // Lo que falta: zona, técnico nuevo con DNI, técnico existente sin almacén y producto nuevo
    await db.persona.create({ data: { empresaId: e, nombre: "QUISPE SIN ALMACEN", nombreNorm: "QUISPE SIN ALMACEN", documento: "40000002" } });
    const nuevas: OperacionExcel[] = [
      { ...base, nOperacion: "N/1", almacenOrigen: "HUB NUEVO", ubicacionOrigen: "HUBX/STOCK", almacenDestino: "ALTAS - PEREZ NUEVO", ubicacionDestino: "APEREZ/STOCK", razonSocialDestino: "PEREZ NUEVO LUIS", rucDniDestino: "40000003", proyectoMacro: "Obra",
        items: [{ sku: "777", producto: "ONT NUEVA ZTE", cantidad: 1, series: ["S-NUEVA"], requiereSerie: true, unidad: "UNIDADES", precioUnitario: 99 }] },
      { ...base, nOperacion: "N/2", almacenDestino: "ALTAS - QUISPE", ubicacionDestino: "AQUISP/STOCK", razonSocialDestino: "QUISPE SIN ALMACEN", rucDniDestino: "40000002",
        items: [{ sku: "1063890", producto: "CONTROL", cantidad: 1, series: [], requiereSerie: false }] },
    ];
    const { faltantes: f } = await revisarImportacion(u, nuevas);
    ok(f.almacenes.length === 1 && f.almacenes[0].codigo === "HUBX", "falta 1 zona (HUB NUEVO, código HUBX)");
    ok(f.tecnicos.length === 2 && f.tecnicos.some((t) => t.dni === "40000003" && !t.yaExiste) && f.tecnicos.some((t) => t.dni === "40000002" && t.yaExiste), "faltan 2 técnicos (uno nuevo y uno sin almacén)");
    ok(!("productos" in f), "no propone crear productos (entran solo por Recepciones)");
    let negado = false;
    try { await crearFaltantes(alm, nuevas); } catch { negado = true; }
    ok(negado, "el almacenero no puede crear lo que falta");
    const cf = await crearFaltantes(u, nuevas);
    ok(cf.creados.almacenes === 1 && cf.creados.tecnicos === 2 && cf.errores.length === 0, `se crea todo (${JSON.stringify(cf)})`);
    const nuevoTec = await db.persona.findFirst({ where: { empresaId: e, documento: "40000003" }, include: { almacen: true } });
    const zonaX = await db.almacen.findFirst({ where: { empresaId: e, codigo: "HUBX" } });
    ok(nuevoTec?.almacen?.codigo === "APEREZ" && nuevoTec.almacen.padreId === zonaX?.id && nuevoTec.almacen.tipo === "CONTRATISTA", "técnico nuevo con su almacén APEREZ dentro de HUB NUEVO");
    const { faltantes: f2, operaciones: on } = await revisarImportacion(u, nuevas);
    ok(f2.almacenes.length + f2.tecnicos.length === 0, "después ya no falta nada");
    ok(on[0].lineas[0].estado === "producto_no_existe" && on[1].lineasOk === 1, "la ONT nueva no se crea (producto no existe) y el control al técnico ya pasa");
    ok(!(await db.producto.findFirst({ where: { empresaId: e, sku: "777" } })), "no se creó ningún producto");
  } finally {
    await db.auditoria.deleteMany({ where: { empresaId: e } }).catch(() => {});
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId: e } } });
    await db.movimiento.deleteMany({ where: { empresaId: e } });
    await db.equipo.deleteMany({ where: { empresaId: e } });
    await db.stock.deleteMany({ where: { almacen: { empresaId: e } } });
    await db.persona.deleteMany({ where: { empresaId: e } });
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
