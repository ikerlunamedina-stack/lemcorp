// API route para Alana — asistente del almacén LEMCORP con Groq (Llama 3.3 70B) + RAG
// Sistema SIMPLE: system prompt corto + datos del inventario + knowledge base + Groq
import { NextRequest, NextResponse } from "next/server";
import { buscarConocimiento, buscarContextoConocimiento } from "@/lib/warehouse-knowledge";

export const runtime = "nodejs";

// ─── OpenRouter (modelos gratis, sin bloqueo de IP) ───
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || "";
const OPENROUTER_MODEL = "nvidia/nemotron-3.5-lightning:free";
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

interface ProductDTO {
  sku: string;
  name: string;
  quantity: number;
  minStock?: number;
  udm?: string;
  precio?: number;
  categoria?: string;
}

interface EquipmentDTO {
  id: string;
  serie: string;
  modelo: string;
  estado: string;
  ubicacion?: string;
}

interface DespachoDTO {
  id: string;
  fecha: number;
  sku: string;
  producto?: string;
  cantidad: number;
  tecnico?: string;
  destino?: string;
}

interface MiembroDTO {
  id: string;
  nombre: string;
  rol: string;
}

function daysAgo(n: number): number {
  return new Date(Date.now() - n * 86400_000).getTime();
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  let requestId = "no-id";

  try {
    const body = await req.json();
    requestId = body.requestId || "no-id";
    const { mensaje, historial, inventario, equipos, miembros, despachos, empresa, usuario } = body;

    const productos: ProductDTO[] = Array.isArray(inventario) ? inventario : [];
    const eqs: EquipmentDTO[] = Array.isArray(equipos) ? equipos : [];
    const pers: MiembroDTO[] = Array.isArray(miembros) ? miembros : [];
    const desps: DespachoDTO[] = Array.isArray(despachos) ? despachos : [];
    const usuarioNombre = typeof usuario === "string" && usuario ? usuario : "operador";
    // memoriaAprendida ELIMINADA — el sistema de [[MEMORIA]] fue borrado.
    // Las memorias viejas del sistema anterior pueden contener datos sensibles
    // (como API keys) que se filtrarían al LLM. No incluir nada.
    const historialMsgs: Array<{ role: string; content: string }> = Array.isArray(historial)
      ? historial.filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      : [];

    // ─── Análisis inteligente del almacén ───
    const totalUnidades = productos.reduce((s, p) => s + p.quantity, 0);
    const bajoStock = productos.filter(p => p.minStock && p.minStock > 0 && p.quantity <= p.minStock);
    const agotados = productos.filter(p => p.quantity === 0);
    const valorTotal = productos.reduce((s, p) => s + (p.precio || 0) * p.quantity, 0);

    const productosTxt = productos.slice(0, 80).map(p =>
      `- ${p.sku} | ${p.name} | Stock: ${p.quantity} ${p.udm || ""} | Mín: ${p.minStock || "N/A"} | Precio: S/${p.precio || 0}`
    ).join("\n");

    const bajoStockTxt = bajoStock.length > 0
      ? `\n\nPRODUCTOS CON BAJO STOCK:\n${bajoStock.map(p => `- ${p.name} (${p.sku}): ${p.quantity}/${p.minStock}`).join("\n")}`
      : "";

    // ─── Equipos con análisis ───
    const eqDisponibles = eqs.filter(e => e.estado === "disponible").length;
    const eqAveriados = eqs.filter(e => e.estado === "averiado").length;
    const eqDespachados = eqs.filter(e => e.estado === "en_retiro").length;
    const eqValorTotal = eqs.reduce((s, e: any) => s + (e.precio || 0), 0);
    // Equipos antiguos (90+ días sin despachar)
    const ahora = Date.now();
    const dias90 = 90 * 86400000;
    const eqAntiguos = eqs.filter(e => e.estado === "disponible" && (ahora - (e.createdAt || ahora)) > dias90);
    const equiposTxt = eqs.length > 0
      ? `\n\nEQUIPOS: ${eqs.length} total (${eqDisponibles} disponibles, ${eqAveriados} averiados, ${eqDespachados} despachados)
- Valor equipos: S/ ${eqValorTotal.toLocaleString("es-PE", { maximumFractionDigits: 0 })}
- Equipos +90 días sin usar: ${eqAntiguos.length}`
      : "";

    // ─── Despachos con análisis ───
    const despachosHoy = desps.filter(d => {
      try { return new Date(d.fecha).toDateString() === new Date().toDateString(); } catch { return false; }
    });
    const despHoyUnidades = despachosHoy.reduce((s, d) => s + d.cantidad, 0);

    // Despachos últimos 7 días
    const dias7 = 7 * 86400000;
    const desp7dias = desps.filter(d => d.fecha > (ahora - dias7));
    const desp7Unidades = desp7dias.reduce((s, d) => s + d.cantidad, 0);

    // Top 5 destinatarios (por unidades)
    const porDest = {};
    for (const d of desps) {
      const t = d.tecnico || "(sin destinatario)";
      porDest[t] = (porDest[t] || 0) + d.cantidad;
    }
    const topDest = Object.entries(porDest).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const topDestTxt = topDest.length > 0
      ? `\nTOP DESTINATARIOS:\n${topDest.map(([t, c]) => `- ${t}: ${c} unidades`).join("\n")}`
      : "";

    // Consumo promedio diario por producto (últimos 30 días)
    const dias30 = 30 * 86400000;
    const desp30 = desps.filter(d => d.fecha > (ahora - dias30));
    const consumoPorSku = {};
    for (const d of desp30) {
      consumoPorSku[d.sku] = (consumoPorSku[d.sku] || 0) + d.cantidad;
    }
    // Predicción: días hasta agotar (para productos con stock > 0)
    const predicciones = productos
      .filter(p => p.quantity > 0 && consumoPorSku[p.sku])
      .map(p => {
        const consumoDiario = consumoPorSku[p.sku] / 30;
        const diasRestantes = Math.floor(p.quantity / consumoDiario);
        return { name: p.name, sku: p.sku, stock: p.quantity, diasRestantes, consumoDiario: consumoDiario.toFixed(1) };
      })
      .filter(p => p.diasRestantes <= 30) // solo alertar los que se agotan en 30 días o menos
      .sort((a, b) => a.diasRestantes - b.diasRestantes);

    const prediccionesTxt = predicciones.length > 0
      ? `\n\n⚠ PREDICCIÓN DE STOCK AGOTÁNDOSE (próximos 30 días):\n${predicciones.map(p =>
          `- ${p.name} (${p.sku}): ${p.stock} und · consume ${p.consumoDiario}/día → se agota en ~${p.diasRestantes} días`
        ).join("\n")}`
      : "";

    // Productos sin movimiento (0 despachos en 30 días con stock > 0)
    const sinMovimiento = productos.filter(p => p.quantity > 0 && !consumoPorSku[p.sku]);
    const sinMovTxt = sinMovimiento.length > 0
      ? `\n\nPRODUCTOS SIN MOVIMIENTO (30 días):\n${sinMovimiento.slice(0, 10).map(p => `- ${p.name} (${p.sku}): ${p.quantity} und estancadas`).join("\n")}${sinMovimiento.length > 10 ? `\n...y ${sinMovimiento.length - 10} más` : ""}`
      : "";

    const despachosTxt = `\nDESPACHOS HOY: ${despachosHoy.length} (${despHoyUnidades} unidades)
DESPACHOS ÚLTIMOS 7 DÍAS: ${desp7dias.length} (${desp7Unidades} unidades)${topDestTxt}`;

    // ─── System prompt MEJORADO ───
    const conocimientoRAG = buscarContextoConocimiento(mensaje);

    const systemPrompt = `Eres Alana, asistente inteligente del almacén LEMCORP. Responde en español peruano, claro y directo.

Eres una IA con acceso a datos EN TIEMPO REAL del almacén. Puedes:
- Responder preguntas con números exactos (stock, despachos, valor)
- Sugerir qué reponer y cuándo (basado en consumo)
- Analizar tendencias y detectar anomalías
- Generar reportes y resúmenes
- Recomendar acciones (FIFO para equipos antiguos, reorden urgente, etc.)

OPERADOR: ${usuarioNombre}
FECHA: ${new Date().toLocaleString("es-PE", { timeZone: "America/Lima" })}

=== RESUMEN DEL ALMACÉN ===
- ${productos.length} productos en catálogo
- ${totalUnidades} unidades totales en stock
- Valor inventario productos: S/ ${valorTotal.toLocaleString("es-PE", { maximumFractionDigits: 0 })}
- ${bajoStock.length} productos con bajo stock
- ${agotados.length} productos agotados
${equiposTxt}
${despachosTxt}

=== DETALLE DE PRODUCTOS ===
${productosTxt}${bajoStockTxt}

=== ANÁLISIS INTELIGENTE ===
${prediccionesTxt}${sinMovTxt}

${conocimientoRAG ? `\n=== CONOCIMIENTO DE LOGÍSTICA ===\n${conocimientoRAG}` : ""}

Cuando te pregunten cantidades, responde con el número exacto. Cuando sugieras reponer, indica cantidades específicas. Sé proactivo: si ves algo preocupante (stock agotándose, equipos antiguos), menciónalo.`;

    // ─── Construir mensajes para Groq ───
    const messages = [
      { role: "system" as const, content: systemPrompt },
      // Últimos 8 mensajes del historial
      ...historialMsgs.slice(-8).map(m => ({
        role: (m.role === "assistant" ? "assistant" : "user") as const,
        content: m.content,
      })),
      // Mensaje actual del usuario
      { role: "user" as const, content: mensaje },
    ];

    // ─── Llamar a Groq ───
    let respuesta = "";
    let usarFallback = false;

    try {
      if (!OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY no configurada");

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45_000);

      const res = await fetch(OPENROUTER_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${OPENROUTER_API_KEY}`,
          "HTTP-Referer": "https://lemcorp.vercel.app",
          "X-Title": "LEMCORP WMS",
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: OPENROUTER_MODEL,
          messages,
          temperature: 0.7,
          max_tokens: 1024,
        }),
      });

      clearTimeout(timeoutId);

      if (!res.ok) {
        const errTxt = await res.text().catch(() => "");
        throw new Error(`OpenRouter HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
      }

      const data = await res.json();
      respuesta = data?.choices?.[0]?.message?.content?.trim() || "";

      if (!respuesta) throw new Error("Respuesta vacía de OpenRouter");

      console.log(`[ALANA-API] ${requestId} ← OpenRouter (${Date.now() - startTime}ms): ${respuesta.slice(0, 100)}...`);
    } catch (err: any) {
      console.error(`[ALANA-API] ${requestId} OpenRouter falló, usando fallback:`, err?.message);
      usarFallback = true;
    }

    // ─── Fallback: usar knowledge base + datos básicos ───
    if (usarFallback) {
      // Buscar en la knowledge base de logística
      const conocimiento = buscarConocimiento(mensaje);
      if (conocimiento) {
        respuesta = conocimiento;
      } else {
        // Respuestas básicas con datos del inventario
        const msg = (mensaje || "").toLowerCase().trim();

        if (/hola|ola|buenas|hey|saludos/i.test(msg)) {
          respuesta = `Hola ${usuarioNombre}. Tienes ${productos.length} productos en catálogo, ${totalUnidades} unidades en stock, ${bajoStock.length} con bajo stock. ¿Qué necesitas?`;
        } else if (/bajo stock|agotad|qu[eé] falta|reponer|pedir/i.test(msg)) {
          if (bajoStock.length === 0 && agotados.length === 0) {
            respuesta = `No hay productos con bajo stock. Todo está por encima del mínimo.`;
          } else {
            respuesta = `Productos que necesitan reposición:\n${bajoStock.concat(agotados).map(p => `• ${p.name} (${p.sku}): ${p.quantity}/${p.minStock || 0}`).join("\n")}`;
          }
        } else if (/stock|inventario|cu[aá]nto tengo/i.test(msg)) {
          respuesta = `Inventario actual:\n• ${productos.length} productos en catálogo\n• ${totalUnidades} unidades totales\n• Valor: S/ ${valorTotal.toLocaleString("es-PE", { maximumFractionDigits: 0 })}\n• ${bajoStock.length} con bajo stock\n• ${agotados.length} agotados`;
        } else if (/equipo/i.test(msg)) {
          respuesta = `Equipos registrados: ${eqs.length} (${eqs.filter(e => e.estado === "disponible").length} disponibles, ${eqs.filter(e => e.estado === "averiado").length} averiados, ${eqs.filter(e => e.estado === "en_retiro").length} en retiro)`;
        } else if (/quien eres|c[oó]mo te llamas|tu nombre/i.test(msg)) {
          respuesta = `Soy Alana, asistente del almacén LEMCORP. Tengo conocimiento de logística, inventario, equipos y despachos. ¿Qué necesitas?`;
        } else {
          respuesta = `No estoy segura de entender. Puedo ayudarte con:\n• Inventario: "qué productos tengo", "qué falta"\n• Equipos: "cómo están los equipos"\n• Logística: "qué es ABC", "cómo recibo mercancía", "qué es FIFO"\n• Matemáticas: "cuánto es 5 por 3"\n\n¿Qué necesitas?`;
        }
      }
    }

    const elapsed = Date.now() - startTime;
    console.log(`[ALANA-API] ${requestId} ← Respuesta enviada (${elapsed}ms)`);

    return NextResponse.json({ ok: true, respuesta, recordatorios: [], memorias: [], acciones: [] });
  } catch (error: any) {
    console.error(`[ALANA-API] ${requestId} ✗ Error:`, error?.message || error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Error interno" },
      { status: 500 }
    );
  }
}
