// Agrega a la empresa DEMO TELECOM un catálogo más completo de materiales (datos inventados) para ver las pantallas
// con más contenido: cables, accesorios de fibra, equipos con serie (router, repetidor, mesh), herramientas y EPP.
// Todo entra por documentos normales (recepciones validadas) y una parte se entrega a los técnicos, así el stock,
// el kardex, el valorizado y el cuadre cuadran. SOLO agrega: no borra nada y no toca otras empresas.
// Si se corre otra vez, no duplica (salta los SKU y las guías que ya existen).
// Uso: bun run scripts/demo-materiales.ts
import { db } from "../src/lib/db";
import { crearProducto } from "../src/lib/server/inventario";
import { accionDocumento, crearDocumento } from "../src/lib/server/documentos";

const empresa = await db.empresa.findFirst({ where: { nombre: "DEMO TELECOM" }, select: { id: true } });
if (!empresa) { console.log("No existe DEMO TELECOM: primero bun run scripts/seed-demo.ts"); process.exit(1); }
const empresaId = empresa.id;

const socios = await db.socio.findMany({ where: { empresaId } });
const operador = socios.find((s) => s.categoria === "CLIENTE")!;
const proveedor = socios.find((s) => s.categoria === "PROVEEDOR")!;
const transportista = socios.find((s) => s.categoria === "TRANSPORTISTA")!;
const zonas = await db.almacen.findMany({ where: { empresaId, tipo: "PRINCIPAL", padreId: null }, orderBy: { codigo: "asc" } });
const tecnicos = await db.almacen.findMany({ where: { empresaId, padreId: { not: null } }, orderBy: { codigo: "asc" } });

// ── Catálogo nuevo ──
type Nuevo = { sku: string; nombre: string; categoria: string; precio: number; udm?: string; serie?: boolean; propio?: boolean; stockMin?: number };
const CATALOGO: Nuevo[] = [
  { sku: "DM-CAB-02", nombre: "Cable drop 2 hilos", categoria: "Cableado", precio: 1.1, udm: "METROS", stockMin: 400 },
  { sku: "DM-CAB-UTP", nombre: "Cable UTP Cat 6", categoria: "Cableado", precio: 1.2, udm: "METROS", stockMin: 300 },
  { sku: "DM-CAB-COAX", nombre: "Cable coaxial RG6", categoria: "Cableado", precio: 0.9, udm: "METROS", stockMin: 300 },
  { sku: "DM-SPL-14", nombre: "Splitter óptico 1x4", categoria: "Accesorios", precio: 8, stockMin: 20 },
  { sku: "DM-SPL-18", nombre: "Splitter óptico 1x8", categoria: "Accesorios", precio: 12, stockMin: 20 },
  { sku: "DM-CTO-16", nombre: "Caja terminal óptica CTO 16 puertos", categoria: "Accesorios", precio: 85, stockMin: 5 },
  { sku: "DM-PATCH-3", nombre: "Patch cord SC/APC 3 m", categoria: "Accesorios", precio: 6, stockMin: 50 },
  { sku: "DM-CONRAP", nombre: "Conector mecánico rápido SC/APC", categoria: "Accesorios", precio: 2, stockMin: 100 },
  { sku: "DM-ROS-02", nombre: "Roseta óptica doble", categoria: "Accesorios", precio: 6, stockMin: 30 },
  { sku: "DM-GRAPA", nombre: "Grapa para cable drop", categoria: "Ferretería", precio: 0.05, stockMin: 1000 },
  { sku: "DM-TEMPL", nombre: "Templador de acero para drop", categoria: "Ferretería", precio: 2.5, stockMin: 100 },
  { sku: "DM-CINTILLO", nombre: "Cintillo plástico 20 cm", categoria: "Ferretería", precio: 0.03, stockMin: 1000 },
  { sku: "DM-RTR-01", nombre: "Router WiFi 6 demo", categoria: "Equipos", precio: 120, serie: true, stockMin: 8 },
  { sku: "DM-REP-01", nombre: "Repetidor WiFi demo", categoria: "Equipos", precio: 55, serie: true, stockMin: 5 },
  { sku: "DM-MESH-01", nombre: "Equipo mesh demo", categoria: "Equipos", precio: 140, serie: true, stockMin: 4 },
  { sku: "DM-HER-PWM", nombre: "Power meter óptico demo", categoria: "Herramientas", precio: 450, serie: true, propio: true },
  { sku: "DM-HER-KIT", nombre: "Kit de herramientas de instalación", categoria: "Herramientas", precio: 150, propio: true },
  { sku: "DM-EPP-GUA", nombre: "Guantes dieléctricos demo", categoria: "EPP", precio: 28, propio: true },
  { sku: "DM-EPP-CHA", nombre: "Chaleco reflectivo demo", categoria: "EPP", precio: 18, propio: true },
  { sku: "DM-EPP-ARN", nombre: "Arnés de seguridad demo", categoria: "EPP", precio: 160, propio: true },
];

const existentes = new Map((await db.producto.findMany({ where: { empresaId }, select: { id: true, sku: true } })).map((p) => [p.sku, p.id]));
let creados = 0;
for (const p of CATALOGO) {
  if (existentes.has(p.sku)) continue;
  const x = await crearProducto({ empresaId, sku: p.sku, nombre: p.nombre, categoria: p.categoria, precio: p.precio, udm: p.udm, requiereSerie: !!p.serie, propiedad: p.propio ? "PROPIO" : "CONSIGNADO", stockMin: p.stockMin });
  existentes.set(p.sku, x.id);
  creados++;
}
const id = (sku: string) => existentes.get(sku)!;

async function validar(docId: string) {
  await accionDocumento(docId, empresaId, "revision");
  await accionDocumento(docId, empresaId, "aprobar");
  await accionDocumento(docId, empresaId, "validar");
}
const yaExiste = async (guia: string) => !!(await db.movimiento.findFirst({ where: { empresaId, documento: guia }, select: { id: true } }));
const series = (pref: string, n: number) => Array.from({ length: n }, (_, i) => `${pref}${String(i + 1).padStart(4, "0")}`);

// ── Recepción del operador en cada zona (consignado) ──
let recepciones = 0, entregas = 0;
const seriesZona: Record<string, { rtr: string[]; rep: string[]; mesh: string[] }> = {};
for (const [i, zona] of zonas.entries()) {
  const letra = (zona.codigo ?? `Z${i}`).slice(0, 1);
  const s = { rtr: series(`RTR${letra}`, 15), rep: series(`REP${letra}`, 10), mesh: series(`MSH${letra}`, 6) };
  seriesZona[zona.id] = s;
  const guia = `T003-00${i + 1}`;
  if (await yaExiste(guia)) continue;
  const rec = await crearDocumento({
    empresaId, tipo: "ENTRADA", tipoOperacion: "CONSIGNACION_RECIBIDA", almacenDestinoId: zona.id, socioId: operador.id,
    documento: guia, transportistaId: transportista.id, placa: "DMO-002", conductor: "Conductor Demo", usuario: "Demo",
    items: [
      { productoId: id("DM-CAB-02"), cantidad: 1500, precioUnitario: 1.1 },
      { productoId: id("DM-CAB-UTP"), cantidad: 800, precioUnitario: 1.2 },
      { productoId: id("DM-CAB-COAX"), cantidad: 600, precioUnitario: 0.9 },
      { productoId: id("DM-SPL-14"), cantidad: 40, precioUnitario: 8 },
      { productoId: id("DM-SPL-18"), cantidad: 30, precioUnitario: 12 },
      { productoId: id("DM-CTO-16"), cantidad: 12, precioUnitario: 85 },
      { productoId: id("DM-PATCH-3"), cantidad: 120, precioUnitario: 6 },
      { productoId: id("DM-CONRAP"), cantidad: 250, precioUnitario: 2 },
      { productoId: id("DM-ROS-02"), cantidad: 60, precioUnitario: 6 },
      { productoId: id("DM-GRAPA"), cantidad: 5000, precioUnitario: 0.05 },
      { productoId: id("DM-TEMPL"), cantidad: 300, precioUnitario: 2.5 },
      { productoId: id("DM-CINTILLO"), cantidad: 3000, precioUnitario: 0.03 },
      { productoId: id("DM-RTR-01"), cantidad: s.rtr.length, series: s.rtr, precioUnitario: 120 },
      { productoId: id("DM-REP-01"), cantidad: s.rep.length, series: s.rep, precioUnitario: 55 },
      { productoId: id("DM-MESH-01"), cantidad: s.mesh.length, series: s.mesh, precioUnitario: 140 },
    ],
  });
  await validar(rec.id);
  recepciones++;
}

// ── Compra de herramientas y EPP (propios de la contrata) en la primera zona ──
const pwm = series("PWM", 6);
if (zonas[0] && !(await yaExiste("F001-0001"))) {
  const compra = await crearDocumento({
    empresaId, tipo: "ENTRADA", tipoOperacion: "COMPRA", almacenDestinoId: zonas[0].id, socioId: proveedor.id,
    documento: "F001-0001", transportistaId: transportista.id, placa: "DMO-003", conductor: "Conductor Demo", usuario: "Demo",
    items: [
      { productoId: id("DM-HER-PWM"), cantidad: pwm.length, series: pwm, precioUnitario: 450 },
      { productoId: id("DM-HER-KIT"), cantidad: 12, precioUnitario: 150 },
      { productoId: id("DM-EPP-GUA"), cantidad: 30, precioUnitario: 28 },
      { productoId: id("DM-EPP-CHA"), cantidad: 30, precioUnitario: 18 },
      { productoId: id("DM-EPP-ARN"), cantidad: 10, precioUnitario: 160 },
    ],
  });
  await validar(compra.id);
  recepciones++;
}

// ── Entregas a los técnicos de cada zona (material consignado nuevo) ──
let k = 0;
for (const zona of zonas) {
  const s = seriesZona[zona.id];
  const suyos = tecnicos.filter((t) => t.padreId === zona.id && t.codigo !== "YPONCE"); // Yola queda sin material para probar
  for (const [j, t] of suyos.entries()) {
    const guia = `T004-0${++k}`;
    if (await yaExiste(guia)) continue;
    const tr = await crearDocumento({
      empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: zona.id, almacenDestinoId: t.id,
      documento: guia, usuario: "Demo",
      items: [
        { productoId: id("DM-CAB-02"), cantidad: 200 },
        { productoId: id("DM-SPL-18"), cantidad: 2 },
        { productoId: id("DM-PATCH-3"), cantidad: 10 },
        { productoId: id("DM-CONRAP"), cantidad: 20 },
        { productoId: id("DM-GRAPA"), cantidad: 300 },
        { productoId: id("DM-TEMPL"), cantidad: 20 },
        { productoId: id("DM-RTR-01"), cantidad: 2, series: s.rtr.slice(j * 2, j * 2 + 2) },
        { productoId: id("DM-REP-01"), cantidad: 1, series: s.rep.slice(j, j + 1) },
      ],
    });
    await validar(tr.id);
    entregas++;
  }
}

console.log(`DEMO TELECOM: ${creados} producto(s) nuevos, ${recepciones} recepción(es) y ${entregas} entrega(s) a técnicos.`);
await db.$disconnect();
