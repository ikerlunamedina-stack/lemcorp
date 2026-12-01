// Registro del sistema (EventoSistema): se guarda, cada empresa ve solo lo suyo, el dueño de la plataforma ve además
// lo de gente sin cuenta, errores con código, alertas para la campana y permisos. Empresas TEMPORALES.
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const ev = await import(P + "server/eventos.ts");
const { db } = await import(P + "db.ts");
const ok = (c: boolean, m: string) => console.log(c ? "PASS" : "FAIL", m);
async function falla(fn: () => Promise<unknown>, m: string, status?: number) {
  try { await fn(); ok(false, m + " (no falló)"); } catch (e: any) { ok(status === undefined || e.status === status, `${m} → "${e.message}"`); }
}
const sufijo = Date.now().toString(36).slice(-6);
const empresas: string[] = [];
const marca = `QA-EV-${sufijo}`;
try {
  const a = await inv.crearEmpresa({ nombre: `ZZ QA Eventos ${sufijo}` }); empresas.push(a.id);
  const b = await inv.crearEmpresa({ nombre: `ZZ QA Eventos Otra ${sufijo}` }); empresas.push(b.id);
  const s = (empresaId: string, rol: string, extra: Record<string, unknown> = {}) => ({ id: `qa-${rol}-${empresaId}`, nombre: `QA ${rol}`, usuario: "qa", email: null, rol, empresaId, empresaNombre: "QA", almacenId: null, almacenNombre: null, debeCambiarPassword: false, ...extra }) as any;
  const adminA = s(a.id, "ADMIN"), adminB = s(b.id, "ADMIN"), supA = s(a.id, "SUPERVISOR"), duenoA = s(a.id, "ADMIN", { esPlataforma: true });

  await ev.guardarEvento({ nivel: "aviso", tipo: "Acceso negado", empresaId: a.id, usuario: "QA ALMACENERO", ip: "203.0.113.9", ruta: "/api/v1/usuarios", estado: 403, detalle: marca });
  await ev.guardarEvento({ nivel: "alerta", tipo: "Cuenta bloqueada", empresaId: a.id, usuario: "QA X", estado: 401, detalle: marca });
  await ev.guardarEvento({ nivel: "alerta", tipo: "Petición desde otro sitio", empresaId: null, ip: "198.51.100.66", estado: 403, detalle: marca });
  await ev.guardarEvento({ nivel: "info", tipo: "Inicio de sesión", empresaId: b.id, usuario: "QA B", detalle: marca });

  const deA = (await ev.listarEventos(adminA, { dias: 1 })).filter((x: any) => x.detalle === marca);
  ok(deA.length === 2 && deA.every((x: any) => x.empresaId === a.id), "la empresa A ve solo sus 2 eventos (ni los de B ni los sin cuenta)");
  ok(deA[0].tipo === "Cuenta bloqueada", "el más reciente primero");
  const delDueno = (await ev.listarEventos(duenoA, { dias: 1 })).filter((x: any) => x.detalle === marca);
  ok(delDueno.length === 3 && delDueno.some((x: any) => x.empresaId === null), "el dueño de la plataforma ve además lo de gente sin cuenta");
  ok((await ev.listarEventos(adminB, { dias: 1 })).filter((x: any) => x.detalle === marca).length === 1, "la empresa B ve solo el suyo");
  ok((await ev.listarEventos(adminA, { dias: 1, nivel: "alerta" })).filter((x: any) => x.detalle === marca).length === 1, "filtro por nivel");
  ok((await ev.alertasRecientes(adminA)) >= 1, "la campana cuenta las alertas de las últimas 24 h");
  await falla(() => ev.listarEventos(supA, {}), "logística no ve el registro del sistema", 403);

  // Error inesperado: respuesta con código, y queda guardado con ese código
  const r = inv.respuestaError(new Error(`falla de prueba ${marca}`));
  const j = await r.json();
  const codigo = String(j.error).match(/E-[A-Z0-9]+/)?.[0];
  ok(r.status === 500 && !!codigo && !String(j.error).includes(marca), `error interno: responde con código (${codigo}) sin mostrar el detalle técnico`);
  let guardado = null;
  for (let i = 0; i < 20 && !guardado; i++) { await Bun.sleep(150); guardado = await db.eventoSistema.findFirst({ where: { tipo: "Error del servidor", detalle: { contains: codigo } } }); }
  ok(!!guardado && guardado.detalle!.includes(marca) && guardado.nivel === "error", "el error queda en el registro con su código y su detalle técnico");
  if (guardado) await db.eventoSistema.delete({ where: { id: guardado.id } });

  // Un mismo evento repetido se guarda una vez por ventana
  ok(ev.tocaRegistrar(`qa|${marca}`, 60_000) && !ev.tocaRegistrar(`qa|${marca}`, 60_000), "un evento repetido se guarda una vez por minuto");
  // Textos largos se recortan
  await ev.guardarEvento({ nivel: "info", tipo: "x".repeat(200), empresaId: a.id, detalle: "y".repeat(5000) });
  const largo = await db.eventoSistema.findFirst({ where: { empresaId: a.id, tipo: { startsWith: "xxxx" } } });
  ok(largo?.tipo.length === 80 && largo?.detalle?.length === 1000, "textos largos se recortan");
} finally {
  await db.eventoSistema.deleteMany({ where: { OR: [{ empresaId: { in: empresas } }, { detalle: marca }] } });
  for (const id of empresas) await db.empresa.delete({ where: { id } }).catch(() => {});
  console.log(`limpieza: ${empresas.length} empresa(s) de prueba eliminada(s)`);
  await db.$disconnect();
}
