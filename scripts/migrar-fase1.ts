// Migra los datos del sistema anterior (blob JSON en DeviceSnapshot "lemcorp-shared")
// a las tablas reales de la Fase 1: Empresa → Obra → Almacén, Stock por almacén,
// Personas (técnicos), Equipos por serie y Movimientos históricos.
//
// NO modifica ni borra el blob: el sistema anterior sigue funcionando igual.
// Es idempotente: si se ejecuta dos veces no duplica nada (usa legacyId / claves únicas).
//
// Uso:
//   bun scripts/migrar-fase1.ts                       → simulación (no escribe nada)
//   bun scripts/migrar-fase1.ts --apply               → escribe en la base de datos
//   Opciones: --empresa "LEMCORP" --obra "ALTAS LIMA" --almacen "HUB ALTAS - LIMA NORTE"
import { PrismaClient, type EstadoEquipoDb, type Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { limpiarNombre, normalizarNombre } from "../src/lib/normalizar";
import { requiereSeriePorNombre } from "../src/lib/types";

interface LegacyProduct { id: string; sku: string; name: string; quantity: number; minStock?: number; stockBajo?: number; maxStock?: number; udm?: string; precio?: number; categoria?: string }
interface LegacyEquipo { id: string; serie: string; modelo: string; estado: string; ubicacion?: string; observacion?: string; mac?: string; cmMac?: string; mtaMac?: string; ua?: string; precio?: number; createdAt?: number }
interface LegacyDespacho { id: string; fecha: number; sku: string; producto: string; cantidad: number; tecnico?: string; destino?: string; observacion?: string; guiaRemision?: string; series?: string[] }
interface LegacyEntrada { id: string; fecha: number; sku: string; producto: string; cantidad: number; observacion?: string; nGuia?: string; series?: string[] }

function arg(nombre: string, porDefecto: string) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

const APPLY = process.argv.includes("--apply");
const NOMBRE_EMPRESA = arg("empresa", "LEMCORP");
const NOMBRE_OBRA = arg("obra", "ALTAS LIMA");
const NOMBRE_ALMACEN = arg("almacen", "HUB ALTAS - LIMA NORTE");

const ESTADOS: Record<string, EstadoEquipoDb> = {
  disponible: "DISPONIBLE",
  averiado: "AVERIADO",
  en_retiro: "EN_RETIRO",
};

const db = new PrismaClient();

async function main() {
  console.log(APPLY ? "▶ MODO APLICAR — se escribirá en la base de datos\n" : "▶ SIMULACIÓN — no se escribe nada (usa --apply para aplicar)\n");

  const snap = await db.deviceSnapshot.findUnique({ where: { deviceId: "lemcorp-shared" } });
  if (!snap) throw new Error('No existe el snapshot "lemcorp-shared"');
  const blob = JSON.parse(snap.payload);
  const products: LegacyProduct[] = blob.products ?? [];
  const equipos: LegacyEquipo[] = blob.equipos ?? [];
  const despachos: LegacyDespacho[] = blob.despachos ?? [];
  const entradas: LegacyEntrada[] = blob.entradas ?? [];
  console.log(`Origen: ${products.length} productos, ${equipos.length} equipos, ${despachos.length} despachos, ${entradas.length} entradas\n`);

  // ── Productos (incluye SKUs que aparecen en movimientos pero no en el catálogo) ──
  const prodPorSku = new Map<string, { sku: string; nombre: string; base?: LegacyProduct }>();
  for (const p of products) prodPorSku.set(p.sku.trim().toUpperCase(), { sku: p.sku.trim().toUpperCase(), nombre: limpiarNombre(p.name), base: p });
  const huerfanos = new Set<string>();
  for (const m of [...despachos, ...entradas]) {
    const sku = (m.sku || "").trim().toUpperCase();
    if (sku && !prodPorSku.has(sku)) {
      prodPorSku.set(sku, { sku, nombre: limpiarNombre(m.producto || sku) });
      huerfanos.add(sku);
    }
  }

  // ── Personas: técnicos únicos (normalizados) ──
  const personas = new Map<string, string>(); // norm → nombre a mostrar
  const variantes = new Map<string, Set<string>>();
  for (const d of despachos) {
    const nombre = limpiarNombre(d.tecnico || d.destino || "");
    const norm = normalizarNombre(nombre);
    if (!norm) continue;
    if (!personas.has(norm)) personas.set(norm, nombre);
    (variantes.get(norm) ?? variantes.set(norm, new Set()).get(norm)!).add(nombre);
  }
  const unificados = [...variantes].filter(([, v]) => v.size > 1);

  // ── Equipos: producto por nombre de modelo ──
  const prodPorNombreNorm = new Map([...prodPorSku.values()].map((p) => [normalizarNombre(p.nombre), p.sku]));
  const seriesVistas = new Set<string>();
  const equiposSinProducto = new Set<string>();
  let seriesDuplicadas = 0;
  for (const e of equipos) {
    const s = e.serie.trim().toUpperCase();
    if (seriesVistas.has(s)) seriesDuplicadas++;
    seriesVistas.add(s);
    if (!prodPorNombreNorm.has(normalizarNombre(e.modelo))) equiposSinProducto.add(e.modelo);
  }

  console.log("Plan:");
  console.log(`  Empresa "${NOMBRE_EMPRESA}" → Obra "${NOMBRE_OBRA}" → Almacén principal "${NOMBRE_ALMACEN}"`);
  console.log(`  ${prodPorSku.size} productos (${huerfanos.size} creados desde movimientos: ${[...huerfanos].join(", ") || "ninguno"})`);
  console.log(`  ${products.filter((p) => p.quantity > 0).length} registros de stock en el almacén principal`);
  console.log(`  ${personas.size} técnicos únicos (de ${new Set(despachos.map((d) => d.tecnico || d.destino)).size} nombres escritos)`);
  for (const [norm, v] of unificados) console.log(`     · unificado ${norm}: ${[...v].map((x) => `"${x}"`).join(" / ")}`);
  console.log(`  ${seriesVistas.size} equipos con serie (${seriesDuplicadas} series duplicadas se omiten)`);
  if (equiposSinProducto.size) console.log(`  ⚠ modelos sin producto en catálogo: ${[...equiposSinProducto].join(", ")}`);
  console.log(`  ${despachos.length} salidas históricas + ${entradas.length} entradas históricas (no alteran el stock)\n`);

  if (!APPLY) return;

  // ── Empresa / Obra / Almacén ──
  const empresa = await db.empresa.upsert({
    where: { nombreNorm: normalizarNombre(NOMBRE_EMPRESA) },
    create: { nombre: limpiarNombre(NOMBRE_EMPRESA), nombreNorm: normalizarNombre(NOMBRE_EMPRESA) },
    update: {},
  });
  const nuevos = await db.movimiento.count({ where: { empresaId: empresa.id, legacyId: null } });
  if (nuevos > 0) {
    throw new Error(`La empresa ya tiene ${nuevos} movimiento(s) nuevos registrados fuera de la migración. Se cancela para no sobrescribir el stock.`);
  }
  const obra = await db.obra.upsert({
    where: { empresaId_nombreNorm: { empresaId: empresa.id, nombreNorm: normalizarNombre(NOMBRE_OBRA) } },
    create: { empresaId: empresa.id, nombre: limpiarNombre(NOMBRE_OBRA), nombreNorm: normalizarNombre(NOMBRE_OBRA) },
    update: {},
  });
  const almacen = await db.almacen.upsert({
    where: { obraId_nombreNorm: { obraId: obra.id, nombreNorm: normalizarNombre(NOMBRE_ALMACEN) } },
    create: {
      empresaId: empresa.id,
      obraId: obra.id,
      nombre: limpiarNombre(NOMBRE_ALMACEN),
      nombreNorm: normalizarNombre(NOMBRE_ALMACEN),
      tipo: "PRINCIPAL",
      codigo: "HUB01",
    },
    update: {},
  });
  // Ubicaciones estándar (si aún no existen) y la principal, donde va todo el stock migrado
  const codigoAlm = almacen.codigo ?? "HUB01";
  await db.ubicacion.createMany({
    data: [
      { codigo: "STOCK", principal: true, liquidable: false },
      { codigo: "AVERIADOS", principal: false, liquidable: false },
      { codigo: "BACKLOG", principal: false, liquidable: true },
    ].map((u) => ({ ...u, empresaId: empresa.id, almacenId: almacen.id, ruta: `${codigoAlm}/${u.codigo}` })),
    skipDuplicates: true,
  });
  const ubicStock = await db.ubicacion.findFirstOrThrow({ where: { almacenId: almacen.id, principal: true } });

  // ── Productos ──
  for (const p of prodPorSku.values()) {
    const b = p.base;
    const data = {
      nombre: p.nombre,
      udm: b?.udm ?? null,
      categoria: b?.categoria ?? (huerfanos.has(p.sku) ? "Sin categoría" : null),
      precio: b?.precio ?? null,
      requiereSerie: b?.categoria === "Equipo" || requiereSeriePorNombre(p.nombre),
      stockMin: b?.minStock ?? null,
      stockBajo: b?.stockBajo ?? null,
      stockMax: b?.maxStock ?? null,
    };
    await db.producto.upsert({
      where: { empresaId_sku: { empresaId: empresa.id, sku: p.sku } },
      create: { empresaId: empresa.id, sku: p.sku, ...data },
      update: data,
    });
  }
  const productosDb = await db.producto.findMany({ where: { empresaId: empresa.id } });
  const idPorSku = new Map(productosDb.map((p) => [p.sku, p.id]));
  console.log(`✓ ${productosDb.length} productos`);

  // ── Stock (valor actual del sistema anterior → almacén principal) ──
  for (const p of products) {
    const productoId = idPorSku.get(p.sku.trim().toUpperCase())!;
    const cantidad = Math.max(0, Math.trunc(p.quantity || 0));
    await db.stock.upsert({
      where: { ubicacionId_productoId: { ubicacionId: ubicStock.id, productoId } },
      create: { ubicacionId: ubicStock.id, almacenId: almacen.id, productoId, cantidad },
      update: { cantidad },
    });
  }
  console.log(`✓ stock cargado en ${almacen.nombre}`);

  // ── Personas ──
  await db.persona.createMany({
    data: [...personas].map(([nombreNorm, nombre]) => ({ empresaId: empresa.id, nombre, nombreNorm, tipo: "TECNICO" as const })),
    skipDuplicates: true,
  });
  const personasDb = await db.persona.findMany({ where: { empresaId: empresa.id } });
  const personaPorNorm = new Map(personasDb.map((p) => [p.nombreNorm, p.id]));
  console.log(`✓ ${personasDb.length} técnicos`);

  // ── Equipos ──
  const vistos = new Set<string>();
  const filasEquipo: Prisma.EquipoCreateManyInput[] = [];
  for (const e of equipos) {
    const serie = e.serie.trim().toUpperCase();
    if (!serie || vistos.has(serie)) continue;
    vistos.add(serie);
    const sku = prodPorNombreNorm.get(normalizarNombre(e.modelo));
    const ubic = (e.ubicacion || "").trim();
    const obs = [e.observacion, ubic && normalizarNombre(ubic) !== "ALMACEN" ? `Ubicación anterior: ${ubic}` : ""].filter(Boolean).join(" · ");
    filasEquipo.push({
      empresaId: empresa.id,
      productoId: sku ? idPorSku.get(sku) ?? null : null,
      serie,
      modelo: limpiarNombre(e.modelo),
      estado: ESTADOS[e.estado] ?? "DISPONIBLE",
      almacenId: almacen.id,
      ubicacionId: ubicStock.id,
      mac: e.mac || null,
      cmMac: e.cmMac || null,
      mtaMac: e.mtaMac || null,
      ua: e.ua || null,
      precio: e.precio ?? null,
      observacion: obs || null,
      legacyId: e.id,
      createdAt: e.createdAt ? new Date(e.createdAt) : undefined,
    });
  }
  let creadosEq = 0;
  for (let i = 0; i < filasEquipo.length; i += 500) {
    creadosEq += (await db.equipo.createMany({ data: filasEquipo.slice(i, i + 500), skipDuplicates: true })).count;
  }
  console.log(`✓ ${creadosEq} equipos nuevos (${filasEquipo.length - creadosEq} ya existían)`);

  // ── Movimientos históricos ──
  const yaMigrados = new Set(
    (await db.movimiento.findMany({ where: { empresaId: empresa.id, legacyId: { not: null } }, select: { legacyId: true } })).map((m) => m.legacyId!),
  );
  const movs: Prisma.MovimientoCreateManyInput[] = [];
  const items: { id: string; movimientoId: string; productoId: string; cantidad: number; series: string[] }[] = [];
  for (const d of despachos) {
    const legacyId = `despacho:${d.id}`;
    if (yaMigrados.has(legacyId) || !(d.cantidad > 0)) continue;
    const id = randomUUID();
    movs.push({
      id,
      empresaId: empresa.id,
      obraId: obra.id,
      tipo: "SALIDA",
      fecha: new Date(d.fecha),
      almacenOrigenId: almacen.id,
      ubicacionOrigenId: ubicStock.id,
      personaId: personaPorNorm.get(normalizarNombre(d.tecnico || d.destino || "")) ?? null,
      documento: d.guiaRemision ?? null,
      observacion: d.observacion ?? null,
      legacyId,
    });
    items.push({ id: randomUUID(), movimientoId: id, productoId: idPorSku.get(d.sku.trim().toUpperCase())!, cantidad: Math.trunc(d.cantidad), series: d.series ?? [] });
  }
  for (const e of entradas) {
    const legacyId = `entrada:${e.id}`;
    if (yaMigrados.has(legacyId) || !(e.cantidad > 0)) continue;
    const id = randomUUID();
    movs.push({
      id,
      empresaId: empresa.id,
      obraId: obra.id,
      tipo: "ENTRADA",
      fecha: new Date(e.fecha),
      almacenDestinoId: almacen.id,
      ubicacionDestinoId: ubicStock.id,
      documento: e.nGuia ?? null,
      observacion: e.observacion ?? null,
      legacyId,
    });
    items.push({ id: randomUUID(), movimientoId: id, productoId: idPorSku.get(e.sku.trim().toUpperCase())!, cantidad: Math.trunc(e.cantidad), series: e.series ?? [] });
  }
  await db.$transaction([
    db.movimiento.createMany({ data: movs }),
    db.movimientoItem.createMany({ data: items }),
  ]);
  console.log(`✓ ${movs.length} movimientos históricos (${yaMigrados.size} ya estaban migrados)`);
  console.log("\nMigración completada. El sistema anterior (blob) no se ha modificado.");
}

main()
  .catch((e) => {
    console.error("✗", e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
