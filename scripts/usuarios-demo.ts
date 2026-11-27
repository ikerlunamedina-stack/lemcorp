// Usuarios de PRUEBA de la empresa DEMO TELECOM (datos inventados), uno por rol, para probar el login.
//   bun run scripts/usuarios-demo.ts
// Solo afecta a la empresa DEMO. Antes de lanzar en producción, borra o desactiva estos usuarios
// (o cambia sus contraseñas) desde Sistema → Usuarios y roles.
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/server/auth";

/** Contraseña de prueba común, en DEMO_PASSWORD del .env (no se sube a GitHub). 8+ caracteres con letras y números. */
const PASSWORD_PRUEBA = process.env.DEMO_PASSWORD ?? "";
if (!/^(?=.*[a-zA-Z])(?=.*\d).{8,}$/.test(PASSWORD_PRUEBA)) {
  console.log("Define DEMO_PASSWORD en el .env (8+ caracteres con letras y números) antes de crear los usuarios de prueba.");
  process.exit(1);
}

const empresa = await db.empresa.findFirst({ where: { nombre: "DEMO TELECOM" } });
if (!empresa) {
  console.log("No existe la empresa DEMO TELECOM. Créala antes con: bun run scripts/seed-demo.ts");
  process.exit(1);
}
const alm = async (codigo: string) => (await db.almacen.findFirstOrThrow({ where: { empresaId: empresa.id, codigo } })).id;

const USUARIOS = [
  { usuario: "demo.admin", nombre: "Admin Demo", rol: "ADMIN" as const, almacenId: null },
  { usuario: "demo.logistica", nombre: "Logística Demo", rol: "SUPERVISOR" as const, almacenId: null },
  { usuario: "demo.almacen", nombre: "Almacenero Norte Demo", rol: "ALMACENERO" as const, almacenId: await alm("NORTE") },
  { usuario: "demo.yola", nombre: "Yola Ponce", rol: "TECNICO" as const, almacenId: await alm("YPONCE") },
];

const hash = await hashPassword(PASSWORD_PRUEBA);
for (const u of USUARIOS) {
  await db.usuario.upsert({
    where: { usuario: u.usuario },
    create: { ...u, empresaId: empresa.id, passwordHash: hash, debeCambiarPassword: false },
    update: { empresaId: empresa.id, nombre: u.nombre, rol: u.rol, almacenId: u.almacenId, passwordHash: hash, activo: true, debeCambiarPassword: false, intentosFallidos: 0, bloqueadoHasta: null },
  });
  console.log(`✓ ${u.usuario.padEnd(16)} ${u.rol}`);
}
console.log(`\nContraseña de prueba: la constante PASSWORD_PRUEBA de este archivo.`);
await db.$disconnect();
