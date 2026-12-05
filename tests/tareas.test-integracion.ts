// Tareas: solo la persona asignada la empieza o la marca hecha; logística (ADMIN/SUPERVISOR) sigue el avance,
// puede cancelar y reabrir, pero no empieza ni termina tareas de otros. Crea y borra su propia empresa temporal.
// Ejecutar: bun run tests/tareas.test-integracion.ts
import { db } from "@/lib/db";
import { cambiarTarea, crearTarea } from "@/lib/server/tareas-justificaciones";

let fallos = 0;
const ok = (cond: unknown, msg: string) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}`); if (!cond) fallos++; };
const falla = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return e instanceof Error ? e.message : String(e); } };

async function main() {
  const sufijo = Date.now().toString(36);
  const empresa = await db.empresa.create({ data: { nombre: `PRUEBA TAREAS ${sufijo}`, nombreNorm: `PRUEBA TAREAS ${sufijo}` } });
  const e = empresa.id;
  try {
    const mk = (nombre: string, rol: "ADMIN" | "ALMACENERO") => db.usuario.create({ data: { empresaId: e, nombre, usuario: `${nombre.toLowerCase()}.${sufijo}`, passwordHash: "x", rol } });
    const a = await mk("Admin", "ADMIN"), p = await mk("Pepe", "ALMACENERO");
    const admin = { id: a.id, nombre: a.nombre, rol: "ADMIN" as const, empresaId: e };
    const pepe = { id: p.id, nombre: p.nombre, rol: "ALMACENERO" as const, empresaId: e };
    const t = await crearTarea(admin as never, { titulo: "Inventario norte", asignadoId: p.id, prioridad: "MEDIA", fechaLimite: null } as never);
    const id = (t as { id?: string; tarea?: { id: string } }).tarea?.id ?? (t as { id: string }).id;
    ok(/asignada/i.test((await falla(cambiarTarea(admin as never, id, { estado: "EN_CURSO" }))) ?? ""), "el admin no puede empezar la tarea de otro");
    ok(/asignada/i.test((await falla(cambiarTarea(admin as never, id, { estado: "HECHA" }))) ?? ""), "el admin no puede marcar hecha la tarea de otro");
    const r1 = await cambiarTarea(pepe as never, id, { estado: "EN_CURSO" });
    ok(r1.tarea.estado === "EN_CURSO" && r1.tarea.iniciadaEn, "la persona asignada la empieza (queda la hora)");
    const r2 = await cambiarTarea(pepe as never, id, { estado: "HECHA", nota: "Listo" });
    ok(r2.tarea.estado === "HECHA" && r2.tarea.terminadaEn, "la persona asignada la marca hecha (queda la hora)");
    const r3 = await cambiarTarea(admin as never, id, { estado: "PENDIENTE" });
    ok(r3.tarea.estado === "PENDIENTE", "el admin sí puede reabrirla");
    const r4 = await cambiarTarea(admin as never, id, { estado: "CANCELADA", nota: "Ya no va" });
    ok(r4.tarea.estado === "CANCELADA", "el admin sí puede cancelarla");
  } finally {
    await db.auditoria.deleteMany({ where: { empresaId: e } }).catch(() => {});
    await db.tarea.deleteMany({ where: { empresaId: e } });
    await db.usuario.deleteMany({ where: { empresaId: e } });
    await db.empresa.delete({ where: { id: e } });
  }
  console.log(fallos ? `${fallos} FALLO(S)` : "Todo OK");
  process.exit(fallos ? 1 : 0);
}
void main();
