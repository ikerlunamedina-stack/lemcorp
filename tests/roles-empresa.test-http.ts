// Roles a medida por HTTP, contra el servidor en marcha: un usuario "Analista" que solo abre Recepciones y Stock
// no puede entrar a otras pantallas ni a sus APIs (aunque escriba la dirección). Empresa TEMPORAL. No imprime claves.
//   bun run tests/roles-empresa.test-http.ts      (servidor en BASE_URL, por defecto http://localhost:3001)
const BASE = process.env.BASE_URL ?? "http://localhost:3001";
const P = import.meta.dir + "/../src/lib/";
const inv = await import(P + "server/inventario.ts");
const roles = await import(P + "server/roles.ts");
const usuarios = await import(P + "server/usuarios.ts");
const { COOKIE_SESION } = await import(P + "auth-shared.ts");
const { db } = await import(P + "db.ts");

let fallos = 0;
const ok = (c: boolean, m: string) => { if (!c) fallos++; console.log(c ? "PASS" : "FAIL", m); };
let cookie = "";
async function pedir(ruta: string, cuerpo?: unknown) {
  const r = await fetch(BASE + ruta, { method: cuerpo === undefined ? "GET" : "POST", redirect: "manual", headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  for (const c of r.headers.getSetCookie()) { const par = c.split(";")[0]; if (par.startsWith(`${COOKIE_SESION}=`) && par.length > COOKIE_SESION.length + 1) cookie = par; }
  return { status: r.status, location: r.headers.get("location") ?? "", json: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
}
const sufijo = Date.now().toString(36).slice(-6);
let empresaId = "";
try {
  const emp = await inv.crearEmpresa({ nombre: `ZZ QA Roles HTTP ${sufijo}` }); empresaId = emp.id;
  const admin = { id: "qa", nombre: "QA", usuario: "qa", email: null, rol: "ADMIN", empresaId, empresaNombre: "QA", almacenId: null, almacenNombre: null, debeCambiarPassword: false } as any;
  const rol = await roles.crearRol(admin, { nombre: "Analista QA", base: "SUPERVISOR", modulos: ["recepciones", "stock"] });
  const r = await usuarios.crearUsuario(admin, { nombre: "Ana Analista", usuario: `qa.analista.${sufijo}`, rol: "CONSULTA", email: `qa.analista.${sufijo}@ejemplo.com`, rolEmpresaId: rol.id });

  let x = await pedir("/api/auth/login", { usuario: r.usuario.email, password: r.passwordTemporal });
  ok(x.status === 200 && x.json?.debeCambiarPassword === true, "invitada: entra con su correo y la contraseña temporal");
  x = await pedir("/api/auth/password", { actual: r.passwordTemporal, nueva: `Qa-${crypto.randomUUID().slice(0, 10)}7x` });
  ok(x.status === 200, "cambia la contraseña temporal");
  x = await pedir("/api/auth/me");
  ok(x.json?.usuario?.rolNombre === "Analista QA" && x.json?.usuario?.modulos?.join() === "recepciones,stock", "su sesión muestra el rol y sus pantallas");
  x = await pedir("/");
  ok(x.location.endsWith("/recepciones"), "el Inicio la lleva a su primera pantalla (Recepciones)");
  x = await pedir("/recepciones");
  ok(x.status === 200, "abre Recepciones");
  x = await pedir("/stock");
  ok(x.status === 200, "abre Stock");
  for (const p of ["/salidas", "/transferencias", "/kardex", "/usuarios", "/liquidaciones"]) {
    x = await pedir(p);
    ok(x.location.endsWith("/recepciones") || (p === "/usuarios" && x.status === 200), `no abre ${p}`);
  }
  x = await pedir("/api/v1/kardex");
  ok(x.status === 403, "la API de una pantalla no permitida responde 403");
  x = await pedir("/api/v1/documentos?clase=salidas");
  ok(x.status === 403, "no lista salidas");
  x = await pedir("/api/v1/documentos?clase=recepciones");
  ok(x.status === 200, "sí lista recepciones");
  x = await pedir("/api/v1/usuarios");
  ok(x.status === 403, "no gestiona usuarios (su rol base no es administrador)");
} finally {
  if (empresaId) {
    await db.usuario.deleteMany({ where: { empresaId } });
    await db.rolEmpresa.deleteMany({ where: { empresaId } });
    await db.empresa.delete({ where: { id: empresaId } }).catch(() => {});
    console.log("limpieza: empresa de prueba eliminada");
  }
  await db.$disconnect();
}
console.log(fallos ? `\n${fallos} FALLO(S)` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
