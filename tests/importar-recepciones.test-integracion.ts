// Importar una recepción (guía PDF / Excel de stock) al sistema nuevo: revisa contra el catálogo y crea en borrador.
// Crea y borra su propia empresa temporal. Ejecutar: bun run tests/importar-recepciones.test-integracion.ts
import { db } from "@/lib/db";
import type { UsuarioSesion } from "@/lib/auth-shared";
import { accionDocumento } from "@/lib/server/documentos";
import { crearRecepcionImportada, fechaIso, limpiarGuia, revisarRecepcion, unirLineas, type RecepcionArchivo } from "@/lib/server/importar-recepciones";

let fallos = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}`); if (!cond) fallos++; };
const falla = async (f: () => Promise<unknown>) => { try { await f(); return ""; } catch (e) { return e instanceof Error ? e.message : String(e); } };

async function main() {
  // ── Funciones puras ──
  ok(fechaIso("05/12/2026") === "2026-12-05" && fechaIso("2026-12-05") === "2026-12-05" && fechaIso("basura") === null, "fechas dd/mm/aaaa y aaaa-mm-dd");
  ok(limpiarGuia("t003- 000123") === "T003-000123", "guía sin espacios y en mayúsculas");
  const unidas = unirLineas([
    { sku: "r1", producto: "Router", cantidad: 1, series: ["a1"] },
    { sku: "R1 ", producto: "Router", cantidad: 1, series: ["A2"] },
    { sku: "C1", producto: "Cable", cantidad: 100, series: [] },
  ]);
  ok(unidas.length === 2 && unidas[0].cantidad === 2 && unidas[0].series.join() === "A1,A2", "une filas del mismo SKU (una fila por serie)");

  const sufijo = Date.now().toString(36);
  const empresa = await db.empresa.create({ data: { nombre: `PRUEBA IMPREC ${sufijo}`, nombreNorm: `PRUEBA IMPREC ${sufijo}` } });
  const e = empresa.id;
  try {
    const obra = await db.obra.create({ data: { empresaId: e, nombre: "Obra", nombreNorm: "OBRA" } });
    const hub = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre: "HUB NORTE", nombreNorm: "HUB NORTE", codigo: "HUBN", tipo: "PRINCIPAL" } });
    const sur = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre: "HUB SUR", nombreNorm: "HUB SUR", codigo: "HUBS", tipo: "PRINCIPAL" } });
    const tec = await db.almacen.create({ data: { empresaId: e, obraId: obra.id, nombre: "TECNICO UNO", nombreNorm: "TECNICO UNO", codigo: "TEC1", tipo: "CONTRATISTA", padreId: hub.id } });
    const ub = async (a: { id: string; codigo: string | null }) => db.ubicacion.create({ data: { empresaId: e, almacenId: a.id, codigo: "STOCK", ruta: `${a.codigo}/STOCK`, principal: true } });
    const uHub = await ub(hub), uSur = await ub(sur); await ub(tec);
    const router = await db.producto.create({ data: { empresaId: e, sku: "R1", nombre: "ROUTER DEMO", requiereSerie: true } });
    const cable = await db.producto.create({ data: { empresaId: e, sku: "C1", nombre: "CABLE DROP" } });
    await db.producto.create({ data: { empresaId: e, sku: "ONT1", nombre: "ONT DEMO", requiereSerie: true } });
    await db.equipo.create({ data: { empresaId: e, productoId: router.id, serie: "EN-SUR", modelo: "DEMO", almacenId: sur.id, ubicacionId: uSur.id } });
    const operador = await db.socio.create({ data: { empresaId: e, nombre: "OPERADOR DEMO", nombreNorm: "OPERADOR DEMO", ruc: "20100000001", categoria: "CLIENTE" } });
    await db.socio.create({ data: { empresaId: e, nombre: "PROVEEDOR DEMO", nombreNorm: "PROVEEDOR DEMO", ruc: "20100000002", categoria: "PROVEEDOR" } });

    const u: UsuarioSesion = { id: "x", nombre: "Prueba", usuario: "prueba", email: null, rol: "ADMIN", empresaId: e, empresaNombre: empresa.nombre, almacenId: null, almacenNombre: null, debeCambiarPassword: false };
    const pdf: RecepcionArchivo = {
      origen: "pdf", guia: "T003-000777", fechaTraslado: "04/12/2026", rucRemitente: "20100000001", nombreRemitente: "OPERADOR", almacenTexto: "",
      lineas: [
        { sku: "R1", producto: "ROUTER", cantidad: 2, series: ["N-1", "N-2"] },
        { sku: "C1", producto: "CABLE", cantidad: 300, series: [] },
        { sku: "R1", producto: "ROUTER", cantidad: 1, series: ["EN-SUR"] },
        { sku: "NOEXISTE", producto: "X", cantidad: 1, series: [] },
        { sku: "ONT1", producto: "ONT", cantidad: 2, series: ["O-1"] },
        { sku: "", producto: "SIN SKU", cantidad: 1, series: [] },
      ],
    };
    const r = await revisarRecepcion(u, pdf);
    const l = (sku: string) => r.lineas.find((x) => x.sku === sku)!;
    ok(r.almacenes.map((a) => a.codigo).sort().join() === "HUBN,HUBS", "solo almacenes que reciben (no el del técnico)");
    ok(r.sugerido.socioId === operador.id && r.sugerido.tipoOperacion === "CONSIGNACION_RECIBIDA", "remitente reconocido por RUC → consignación recibida");
    ok(r.fechaTraslado === "2026-12-04" && !r.guiaRepetida, "fecha de traslado y guía libre");
    ok(l("R1").estado === "serie_en_almacen" && l("R1").seriesMal.join() === "EN-SUR", `router con una serie que ya está en un almacén no pasa (${l("R1").estado})`);
    ok(l("C1").estado === "ok" && l("C1").cantidad === 300, "cable sin serie: OK");
    ok(l("NOEXISTE").estado === "producto_no_existe" && !!l("NOEXISTE").detalle?.includes("Maestros"), "SKU no registrado: pide crearlo en Maestros → Productos");
    ok(l("ONT1").estado === "falta_serie", "producto con serie y menos series que cantidad");
    ok(r.lineas.some((x) => x.estado === "sin_sku"), "fila sin SKU");
    ok(r.lineasOk === 1, "solo 1 línea OK");

    // Sin destino no se crea; con destino de técnico tampoco
    ok((await falla(() => crearRecepcionImportada(u, pdf, {}))).includes("almacén"), "pide elegir el almacén");
    ok((await falla(() => crearRecepcionImportada(u, pdf, { almacenId: tec.id }))) !== "", "no deja recibir en el stock de un técnico");

    // Excel con el router corregido: series nuevas, una repetida en el archivo
    const excel: RecepcionArchivo = {
      origen: "excel", guia: "", fechaTraslado: "", rucRemitente: "", nombreRemitente: "", almacenTexto: "HUB NORTE",
      lineas: [
        { sku: "R1", producto: "ROUTER", cantidad: 1, series: ["X-1"] },
        { sku: "R1", producto: "ROUTER", cantidad: 1, series: ["X-1"] },
      ],
    };
    const rx = await revisarRecepcion(u, excel);
    ok(rx.sugerido.almacenId === hub.id, "almacén sugerido por el nombre que trae el Excel");
    ok(rx.lineas[0].estado === "serie_repetida", "serie repetida en el archivo");

    // Crear con lo OK (cable) + router con series nuevas
    const bueno: RecepcionArchivo = { ...pdf, lineas: [{ sku: "R1", producto: "ROUTER", cantidad: 2, series: ["n-1", "N-2"] }, { sku: "C1", producto: "CABLE", cantidad: 300, series: [] }, { sku: "NOEXISTE", producto: "X", cantidad: 1, series: [] }] };
    const c = await crearRecepcionImportada(u, bueno, { almacenId: hub.id, socioId: operador.id, tipoOperacion: "CONSIGNACION_RECIBIDA" });
    ok(c.lineas === 2 && c.omitidas === 1, "se crea con 2 líneas y 1 omitida");
    const doc = await db.movimiento.findUnique({ where: { id: c.id }, include: { items: true } });
    ok(doc?.estado === "BORRADOR" && doc.tipo === "ENTRADA" && doc.documento === "T003-000777" && doc.almacenDestinoId === hub.id && doc.socioId === operador.id, "recepción en borrador con guía, almacén y remitente");
    ok(doc?.fechaTraslado?.toISOString().slice(0, 10) === "2026-12-04", "con la fecha de traslado");
    ok(!(await db.stock.findFirst({ where: { almacenId: hub.id } })), "el stock no se mueve hasta validar");
    const aud = await db.auditoria.findFirst({ where: { empresaId: e, accion: "Importó recepción" } });
    ok(!!aud, "queda en el historial");

    // La misma guía no se repite; las series en una recepción pendiente tampoco
    const r2 = await revisarRecepcion(u, bueno);
    ok(r2.guiaRepetida?.id === c.id, "detecta la guía ya registrada");
    ok((await falla(() => crearRecepcionImportada(u, bueno, { almacenId: hub.id }))).includes("ya está"), "no crea dos recepciones con la misma guía");
    const r3 = await revisarRecepcion(u, { ...bueno, guia: "T003-000778" });
    ok(r3.lineas.find((x) => x.sku === "R1")?.estado === "serie_en_otro_documento", "series ya puestas en otra recepción pendiente");

    // Al validar entra el stock y se crean los equipos
    await accionDocumento(c.id, e, "revision");
    await accionDocumento(c.id, e, "aprobar");
    await accionDocumento(c.id, e, "validar");
    const sCable = await db.stock.findUnique({ where: { ubicacionId_productoId: { ubicacionId: uHub.id, productoId: cable.id } } });
    const eqs = await db.equipo.findMany({ where: { empresaId: e, serie: { in: ["N-1", "N-2"] } } });
    ok(sCable?.cantidad === 300 && eqs.length === 2 && eqs.every((x) => x.almacenId === hub.id), "al validar: 300 de cable y 2 routers en HUB NORTE");

    // El almacenero solo recibe en su almacén
    const alm: UsuarioSesion = { ...u, rol: "ALMACENERO", almacenId: sur.id, almacenNombre: sur.nombre };
    const ra = await revisarRecepcion(alm, excel);
    ok(ra.almacenes.length === 1 && ra.almacenes[0].id === sur.id, "el almacenero solo ve su almacén");
    ok((await falla(() => crearRecepcionImportada(alm, { ...bueno, guia: "T003-9" }, { almacenId: hub.id }))) !== "", "el almacenero no recibe en otro almacén");
    const cons: UsuarioSesion = { ...u, rol: "CONSULTA" };
    ok((await falla(() => revisarRecepcion(cons, excel))) !== "", "consulta no importa");
    void uSur;
  } finally {
    await db.auditoria.deleteMany({ where: { empresaId: e } }).catch(() => {});
    await db.eventoSistema.deleteMany({ where: { empresaId: e } }).catch(() => {});
    await db.movimientoItem.deleteMany({ where: { movimiento: { empresaId: e } } });
    await db.movimiento.deleteMany({ where: { empresaId: e } });
    await db.equipo.deleteMany({ where: { empresaId: e } });
    await db.stock.deleteMany({ where: { almacen: { empresaId: e } } });
    await db.socio.deleteMany({ where: { empresaId: e } });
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
