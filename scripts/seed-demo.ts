// Crea (o recrea) la empresa "DEMO TELECOM" con datos inventados para probar el sistema
// sin tocar los datos reales. Estructura:
//   Proyecto FIBRA LIMA DEMO
//     ├─ Almacén Norte → técnicos/cuadrillas del norte (Yola Ponce, …)
//     ├─ Almacén Sur   → …
//     ├─ Almacén Este  → …
//     └─ Almacén Oeste → …
// Uso:
//   bun run scripts/seed-demo.ts            → crea la demo (si ya existe, no hace nada)
//   bun run scripts/seed-demo.ts --recrear  → borra la demo y la vuelve a crear
// Para ver la demo en la app con el login desactivado: ADMIN_IMPLICITO=demo.admin en .env
import { randomBytes } from "node:crypto";
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/server/auth";
import { crearAlmacen, crearAlmacenTecnico, crearEmpresa, crearObra, crearPersona, crearProducto } from "../src/lib/server/inventario";
import { accionDocumento, crearDocumento } from "../src/lib/server/documentos";
import { accionOT, actualizarOT, crearOTsMasivo, crearServicio } from "../src/lib/server/ordenes";
import { crearSocio } from "../src/lib/server/socios";

const NOMBRE = "DEMO TELECOM";
const USUARIO_ADMIN = "demo.admin";

async function borrarDemo(empresaId: string) {
  await db.$transaction(async (tx) => {
    await tx.oTMaterial.deleteMany({ where: { ot: { empresaId } } });
    await tx.ordenTrabajo.deleteMany({ where: { empresaId } });
    await tx.servicioOT.updateMany({ where: { empresaId }, data: { parentId: null } });
    await tx.servicioOT.deleteMany({ where: { empresaId } });
    await tx.movimientoItem.deleteMany({ where: { movimiento: { empresaId } } });
    await tx.movimiento.deleteMany({ where: { empresaId } });
    await tx.equipo.deleteMany({ where: { empresaId } });
    await tx.stock.deleteMany({ where: { almacen: { empresaId } } });
    await tx.producto.deleteMany({ where: { empresaId } });
    await tx.socio.deleteMany({ where: { empresaId } });
    await tx.persona.updateMany({ where: { empresaId }, data: { almacenId: null } });
    await tx.persona.deleteMany({ where: { empresaId } });
    await tx.sesion.deleteMany({ where: { usuario: { empresaId } } });
    // El admin de la demo se conserva (se reasigna al final); el resto de usuarios se borra
    await tx.usuario.deleteMany({ where: { empresaId, usuario: { not: USUARIO_ADMIN } } });
    await tx.usuario.updateMany({ where: { empresaId }, data: { almacenId: null } });
    await tx.ubicacion.deleteMany({ where: { empresaId } });
    await tx.almacen.updateMany({ where: { empresaId }, data: { padreId: null } });
    await tx.almacen.deleteMany({ where: { empresaId } });
    await tx.obra.deleteMany({ where: { empresaId } });
  }, { timeout: 60_000 });
}

/** Flujo completo de un documento: borrador → revisión → aprobado → validado. */
async function validarDoc(id: string) {
  await accionDocumento(id, empresaId, "revision");
  await accionDocumento(id, empresaId, "aprobar");
  await accionDocumento(id, empresaId, "validar");
}

const existente = await db.empresa.findFirst({ where: { nombre: NOMBRE } });
if (existente && !process.argv.includes("--recrear")) {
  console.log(`La empresa ${NOMBRE} ya existe. Usa --recrear para volver a crearla.`);
  await db.$disconnect();
  process.exit(0);
}
let empresaId: string;
if (existente) {
  await borrarDemo(existente.id);
  empresaId = existente.id;
  console.log("Demo anterior vaciada");
} else {
  empresaId = (await crearEmpresa({ nombre: NOMBRE, ruc: "20999999991" })).id;
}

// ── Proyecto y almacenes de zona ──
const proyecto = await crearObra({ empresaId, nombre: "Proyecto Fibra Lima Demo", codigo: "FIBRA" });
const zonas = {
  NORTE: await crearAlmacen({ empresaId, obraId: proyecto.id, nombre: "Almacen Norte", tipo: "PRINCIPAL", codigo: "NORTE" }),
  SUR: await crearAlmacen({ empresaId, obraId: proyecto.id, nombre: "Almacen Sur", tipo: "PRINCIPAL", codigo: "SUR" }),
  ESTE: await crearAlmacen({ empresaId, obraId: proyecto.id, nombre: "Almacen Este", tipo: "PRINCIPAL", codigo: "ESTE" }),
  OESTE: await crearAlmacen({ empresaId, obraId: proyecto.id, nombre: "Almacen Oeste", tipo: "PRINCIPAL", codigo: "OESTE" }),
};

// ── Técnicos / cuadrillas de cada zona (nombres inventados) ──
const CUADRILLAS: Record<keyof typeof zonas, [string, string][]> = {
  NORTE: [["Yola Ponce", "YPONCE"], ["Marco Salas", "MSALAS"], ["Rosa Medina", "RMEDIN"]],
  SUR: [["Jorge Paredes", "JPARED"], ["Lucia Torres", "LTORRE"]],
  ESTE: [["Pedro Huaman", "PHUAMA"], ["Ana Flores", "AFLORE"]],
  OESTE: [["Diego Castro", "DCASTR"], ["Elena Rios", "ERIOS"]],
};
const tec: Record<string, Awaited<ReturnType<typeof crearAlmacenTecnico>>> = {};
for (const [zona, lista] of Object.entries(CUADRILLAS) as [keyof typeof zonas, [string, string][]][]) {
  for (const [nombre, codigo] of lista) {
    const p = await crearPersona({ empresaId, nombre, tipo: "TECNICO" });
    tec[codigo] = await crearAlmacenTecnico({ empresaId, personaId: p.id, obraId: proyecto.id, codigo, padreId: zonas[zona].id });
  }
}

// ── Productos ──
const cable = await crearProducto({ empresaId, sku: "DM-CAB-01", nombre: "Cable drop 1 hilo", udm: "METROS", categoria: "Cableado", precio: 0.8, stockMin: 500 });
const rj45 = await crearProducto({ empresaId, sku: "DM-RJ45", nombre: "Conector RJ45", categoria: "Accesorios", precio: 0.5, stockMin: 200 });
const conector = await crearProducto({ empresaId, sku: "DM-CON-01", nombre: "Conector SC/APC", categoria: "Accesorios", precio: 1.5, stockMin: 100 });
const roseta = await crearProducto({ empresaId, sku: "DM-ROS-01", nombre: "Roseta optica", categoria: "Accesorios", precio: 4, stockMin: 50 });
const ont = await crearProducto({ empresaId, sku: "DM-ONT-01", nombre: "ONT demo GPON", categoria: "Equipos", precio: 95, requiereSerie: true, stockMin: 10 });
const deco = await crearProducto({ empresaId, sku: "DM-DEC-01", nombre: "Decodificador demo HD", categoria: "Equipos", precio: 60, requiereSerie: true, stockMin: 5 });

const cliente = await crearSocio(empresaId, { nombre: "Operador Demo", ruc: "20999999993", categoria: "CLIENTE" });
await crearSocio(empresaId, { nombre: "Proveedor Demo", ruc: "20999999994", categoria: "PROVEEDOR" });
const transp = await crearSocio(empresaId, { nombre: "Transportes Demo", ruc: "20999999995", categoria: "TRANSPORTISTA" });

// ── Recepción del operador en cada almacén de zona (validadas) ──
const series = (pref: string, n: number) => Array.from({ length: n }, (_, i) => `${pref}${String(i + 1).padStart(4, "0")}`);
const seriesZona: Record<string, { onts: string[]; decos: string[] }> = {};
let g = 1;
for (const [zona, alm] of Object.entries(zonas)) {
  const onts = series(`ONT${zona.slice(0, 1)}`, 20), decos = series(`DEC${zona.slice(0, 1)}`, 8);
  seriesZona[zona] = { onts, decos };
  const rec = await crearDocumento({
    empresaId, tipo: "ENTRADA", tipoOperacion: "CONSIGNACION_RECIBIDA", almacenDestinoId: alm.id, socioId: cliente.id,
    documento: `T001-00${g++}`, transportistaId: transp.id, placa: "DMO-001", conductor: "Conductor Demo", usuario: "Demo",
    items: [
      { productoId: cable.id, cantidad: 2000, precioUnitario: 0.8 },
      { productoId: rj45.id, cantidad: 500, precioUnitario: 0.5 },
      { productoId: conector.id, cantidad: 300, precioUnitario: 1.5 },
      { productoId: roseta.id, cantidad: 100, precioUnitario: 4 },
      { productoId: ont.id, cantidad: onts.length, series: onts, precioUnitario: 95 },
      { productoId: deco.id, cantidad: decos.length, series: decos, precioUnitario: 60 },
    ],
  });
  await validarDoc(rec.id);
}

// ── Entregas de cada zona a sus técnicos (Yola Ponce queda sin material para probar la primera transferencia) ──
let n = 0;
for (const [zona, lista] of Object.entries(CUADRILLAS) as [keyof typeof zonas, [string, string][]][]) {
  let i = 0;
  for (const [, codigo] of lista) {
    if (codigo === "YPONCE") continue;
    const s = seriesZona[zona];
    const tr = await crearDocumento({
      empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "CONSIGNACION_ENTREGADA", almacenOrigenId: zonas[zona].id, almacenDestinoId: tec[codigo].id,
      documento: `T002-0${++n}`, usuario: "Demo",
      items: [
        { productoId: cable.id, cantidad: 300 },
        { productoId: rj45.id, cantidad: 30 },
        { productoId: conector.id, cantidad: 30 },
        { productoId: roseta.id, cantidad: 10 },
        { productoId: ont.id, cantidad: 4, series: s.onts.slice(i * 4, i * 4 + 4) },
        { productoId: deco.id, cantidad: 2, series: s.decos.slice(i * 2, i * 2 + 2) },
      ],
    });
    await validarDoc(tr.id);
    i++;
  }
}
// Una transferencia en borrador para ver estados
await crearDocumento({ empresaId, tipo: "TRANSFERENCIA", tipoOperacion: "ENTRE_ALMACENES", almacenOrigenId: zonas.SUR.id, almacenDestinoId: zonas.OESTE.id, usuario: "Demo", items: [{ productoId: cable.id, cantidad: 200 }] });

// ── Catálogo de servicios del proyecto ──
const inst = await crearServicio({ empresaId, obraId: proyecto.id, nombre: "Instalacion" });
const ftth = await crearServicio({ empresaId, obraId: proyecto.id, parentId: inst.id, nombre: "FTTH" });
const alta = await crearServicio({ empresaId, obraId: proyecto.id, parentId: ftth.id, nombre: "Alta nueva" });
await crearServicio({ empresaId, obraId: proyecto.id, parentId: ftth.id, nombre: "Migracion" });
const mant = await crearServicio({ empresaId, obraId: proyecto.id, nombre: "Mantenimiento" });
const averia = await crearServicio({ empresaId, obraId: proyecto.id, parentId: mant.id, nombre: "Averia" });
const cambioOnt = await crearServicio({ empresaId, obraId: proyecto.id, parentId: averia.id, nombre: "Cambio de ONT" });
const retiro = await crearServicio({ empresaId, obraId: proyecto.id, nombre: "Retiro" });
await crearServicio({ empresaId, obraId: proyecto.id, parentId: retiro.id, nombre: "Baja de servicio" });

// ── Liquidaciones por SOT: logística las carga, el técnico las rellena y envía, logística valida ──
const hoy = new Date();
await crearOTsMasivo(empresaId, [
  { sot: "70010001", tecnico: "MSALAS", cliente: "Cliente Demo A", documento: "10000001", direccion: "Av. Demo 123" },
  { sot: "70010002", tecnico: "JPARED", cliente: "Cliente Demo B", direccion: "Jr. Prueba 456" },
  { sot: "70010003", tecnico: "YPONCE", cliente: "Cliente Demo C", direccion: "Calle Ejemplo 789" },
  { sot: "70010004", tecnico: "YPONCE", cliente: "Cliente Demo D", direccion: "Av. Los Pinos 321" },
  { sot: "70010005", tecnico: "PHUAMA", cliente: "Cliente Demo E", direccion: "Psje. Las Flores 12" },
], "Logística Demo");
const sot = async (n: string) => db.ordenTrabajo.findFirstOrThrow({ where: { empresaId, numero: n } });
// 70010001: instalación liquidada (rellenada por el técnico, validada por logística)
const o1 = await sot("70010001");
await actualizarOT(o1.id, {
  empresaId, almacenId: tec.MSALAS.id, servicioId: alta.id, clienteNombre: "Cliente Demo A", clienteDocumento: "10000001", direccion: "Av. Demo 123",
  fechaAtencion: hoy, numeroActa: "ACT-0001", confirmacionServicio: "CNF-0001",
  materiales: [{ productoId: cable.id, cantidad: 80 }, { productoId: rj45.id, cantidad: 2 }, { productoId: roseta.id, cantidad: 1 }, { productoId: ont.id, cantidad: 1, series: [seriesZona.NORTE.onts[0]] }],
});
await accionOT(o1.id, empresaId, "enviar");
await accionOT(o1.id, empresaId, "liquidar", "Logística Demo");
// 70010002: cambio de ONT enviado, en aprobación (con equipo retirado)
const o2 = await sot("70010002");
await actualizarOT(o2.id, {
  empresaId, almacenId: tec.JPARED.id, servicioId: cambioOnt.id, clienteNombre: "Cliente Demo B", direccion: "Jr. Prueba 456", fechaAtencion: hoy, numeroActa: "ACT-0002",
  materiales: [{ productoId: ont.id, cantidad: 1, series: [seriesZona.SUR.onts[0]] }, { productoId: conector.id, cantidad: 1 }],
  retiros: [{ productoId: ont.id, cantidad: 1, series: ["ONTVIEJA0001"] }],
});
await accionOT(o2.id, empresaId, "enviar");
// El resto queda "por llenar" para que los técnicos lo rellenen

// ── Administrador de la demo (contraseña aleatoria que nadie conoce: solo sirve con el login desactivado) ──
await db.usuario.upsert({
  where: { usuario: USUARIO_ADMIN },
  create: { empresaId, nombre: "Admin Demo", usuario: USUARIO_ADMIN, rol: "ADMIN", debeCambiarPassword: false, passwordHash: await hashPassword(randomBytes(24).toString("hex")) },
  update: { empresaId, activo: true },
});

console.log(`Empresa ${NOMBRE}: proyecto "${proyecto.nombre}", 4 almacenes de zona, ${Object.keys(tec).length} técnicos, 6 productos y 5 SOT.`);
await db.$disconnect();
