// Alana — asistente del almacén. Responde con los datos REALES de la empresa del usuario
// (almacenes, cuadrillas, reservas, documentos y liquidaciones), leídos en el servidor.
//   Modelo: OpenRouter. OPENROUTER_API_KEY (obligatoria para usar modelo) y OPENROUTER_MODEL (opcional).
//   Sin clave o si el modelo falla, responde las preguntas frecuentes con los mismos datos reales.
import { NextRequest, NextResponse } from "next/server";
import { requerirUsuario } from "@/lib/server/auth";
import { registrarEvento } from "@/lib/server/eventos";
import { excedeUso } from "@/lib/server/limite-intentos";
import { respuestaError } from "@/lib/server/inventario";
import { construirContextoIA, type ResumenIA } from "@/lib/server/contexto-ia";
import { buscarConocimiento, buscarContextoConocimiento } from "@/lib/warehouse-knowledge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const MODELO_POR_DEFECTO = "nvidia/nemotron-3.5-lightning:free";

const n = (x: number) => x.toLocaleString("es-PE");

/** Respuestas sin modelo, con los datos reales (cuando no hay clave o el modelo no responde). */
function respuestaSinModelo(mensaje: string, nombre: string, r: ResumenIA["datos"]): string {
  const msg = mensaje.toLowerCase();
  if (/^(hola|buenas|hey|saludos)/.test(msg.trim())) {
    return `Hola ${nombre}. Hay ${n(r.unidades)} unidades en tus almacenes (${n(r.reservado)} reservadas), ${r.docsPendientes} documentos por validar y ${r.otsEnAprobacion} liquidaciones en aprobación. ¿Qué necesitas?`;
  }
  if (!/retir/.test(msg) && /m[ií]nimo|bajo stock|agotad|reponer|falta|pedir/.test(msg)) {
    return r.bajoMinimo.length
      ? `Productos en o bajo su mínimo:\n${r.bajoMinimo.map((b) => `• ${b.nombre}: ${n(b.disponible)} disponibles (mínimo ${b.minimo})`).join("\n")}`
      : "Ningún producto está en o bajo su mínimo.";
  }
  if (/retir/.test(msg)) {
    return r.retiros.length
      ? `Equipos retirados a clientes que aún están en el almacén del técnico (ubicación RETIRO):\n${r.retiros.map((x) => `• ${x.tecnico}: ${x.unidades}`).join("\n")}`
      : "No hay equipos retirados pendientes de devolver.";
  }
  if (/t[eé]cnico|cuadrilla|qui[eé]n tiene|lleva/.test(msg)) {
    return r.tecnicos.length
      ? `Stock por técnico:\n${r.tecnicos.slice(0, 10).map((t) => `• ${t.nombre}: ${n(t.unidades)} unidades · ${t.series} equipos con serie`).join("\n")}`
      : "No hay técnicos con almacén.";
  }
  if (/liquidaci|sot|aprobaci/.test(msg)) {
    return `Liquidaciones: ${r.otsPorLlenar} SOT por llenar y ${r.otsEnAprobacion} en aprobación (logística debe revisarlas contra el acta).`;
  }
  if (/pendiente|validar|revisi|transferenc/.test(msg)) {
    return `Hay ${r.docsPendientes} documentos en revisión o aprobados esperando validación.`;
  }
  if (/stock|inventario|cu[aá]nt/.test(msg)) {
    return `Inventario: ${n(r.unidades)} unidades físicas, ${n(r.reservado)} reservadas, ${r.productos} productos en el catálogo, ${r.bajoMinimo.length} en o bajo su mínimo.`;
  }
  return buscarConocimiento(mensaje)
    ?? "Puedo responderte sobre stock, productos bajo mínimo, qué tiene cada técnico, equipos retirados, documentos pendientes y liquidaciones. Para respuestas más completas, configura OPENROUTER_API_KEY.";
}

export async function POST(req: NextRequest) {
  const inicio = Date.now();
  try {
    const u = await requerirUsuario();
    if (excedeUso(`ia:${u.id}`, 30, 10 * 60_000)) {
      registrarEvento({ nivel: "aviso", tipo: "Límite de uso de Alana", estado: 429, detalle: "Más de 30 preguntas en 10 min" }, u, 10 * 60_000);
      return NextResponse.json({ ok: false, error: "Hiciste muchas preguntas seguidas. Espera unos minutos." }, { status: 429 });
    }
    const body = await req.json().catch(() => ({}));
    const mensaje = typeof body.mensaje === "string" ? body.mensaje.slice(0, 2000) : "";
    if (!mensaje.trim()) return NextResponse.json({ ok: false, error: "Escribe una pregunta" }, { status: 400 });
    const historial: { role: "user" | "assistant"; content: string }[] = Array.isArray(body.historial)
      ? body.historial
        .filter((m: { role?: string; content?: unknown }) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
        .slice(-8)
        .map((m: { role: "user" | "assistant"; content: string }) => ({ role: m.role, content: m.content.slice(0, 4000) }))
      : [];

    const resumen = await construirContextoIA(u.empresaId);
    const clave = process.env.OPENROUTER_API_KEY || "";
    const modelo = process.env.OPENROUTER_MODEL || MODELO_POR_DEFECTO;

    if (clave) {
      const conocimiento = buscarContextoConocimiento(mensaje);
      const sistema = `Eres Alana, la asistente del sistema de almacén Pirwa. Respondes en español, de forma clara, breve y profesional.

CÓMO FUNCIONA LA EMPRESA: es una contrata que recibe material de su cliente (p. ej. un operador de telecomunicaciones), lo guarda en almacenes de zona y lo entrega a sus técnicos/cuadrillas, que tienen cada uno su propio almacén. Los técnicos liquidan por SOT lo que instalan (sale de su almacén) y lo que retiran a clientes (entra a su ubicación RETIRO). Los documentos pasan por borrador → en revisión → aprobado → validado; desde "en revisión" el material queda reservado. Disponible = físico − reservado.

REGLAS:
- Usa SOLO los datos de abajo. Si algo no está en los datos, dilo ("no tengo ese dato") en lugar de inventarlo.
- Da números exactos y nombres concretos. Si sugieres reponer o repartir, di cuánto y a quién.
- Señala lo urgente si lo ves: productos bajo mínimo, cobertura de pocos días, documentos o liquidaciones antiguas sin revisar, retiros sin devolver.
- No puedes crear ni modificar registros: si te lo piden, explica en qué pantalla se hace.

USUARIO: ${u.nombre} (${u.rol})
FECHA: ${new Date().toLocaleString("es-PE", { timeZone: "America/Lima" })}

DATOS ACTUALES DEL SISTEMA
${resumen.texto}${conocimiento ? `\n\nCONOCIMIENTO DE LOGÍSTICA\n${conocimiento}` : ""}`;

      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 45_000);
        const res = await fetch(OPENROUTER_ENDPOINT, {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${clave}`, "X-Title": "Pirwa" },
          body: JSON.stringify({ model: modelo, temperature: 0.2, max_tokens: 1200, messages: [{ role: "system", content: sistema }, ...historial, { role: "user", content: mensaje }] }),
        });
        clearTimeout(t);
        if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
        const data = await res.json();
        const respuesta: string = data?.choices?.[0]?.message?.content?.trim() ?? "";
        if (respuesta) {
          console.log(`[alana] ${modelo} ${Date.now() - inicio}ms`);
          return NextResponse.json({ ok: true, respuesta, modelo, recordatorios: [], memorias: [], acciones: [] });
        }
        throw new Error("respuesta vacía");
      } catch (e) {
        console.error("[alana] el modelo falló, respondo sin modelo:", e instanceof Error ? e.message : e);
      }
    }

    return NextResponse.json({ ok: true, respuesta: respuestaSinModelo(mensaje, u.nombre.split(" ")[0], resumen.datos), modelo: null, recordatorios: [], memorias: [], acciones: [] });
  } catch (e) {
    return respuestaError(e);
  }
}
