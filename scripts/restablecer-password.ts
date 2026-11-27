// Restablece la contraseña de un usuario desde la terminal (por ejemplo, si el único
// administrador la olvidó). La contraseña se escribe OCULTA y nunca se muestra ni se guarda en claro.
// También desbloquea la cuenta y cierra todas sus sesiones abiertas.
//
// Uso:  bun scripts/restablecer-password.ts <usuario o correo>
import { createInterface } from "node:readline";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/server/auth";
import { problemaPassword } from "../src/lib/auth-shared";

const db = new PrismaClient();

// Un único lector para todas las preguntas (funciona en terminal y con entrada redirigida).
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
const salida = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
let ocultar = false;
salida._writeToOutput = (s: string) => {
  if (!ocultar) { salida.output.write(s); return; }
  if (s.includes("\n") || s.includes("\r")) salida.output.write("\n"); // no se muestra lo que se escribe
};
const lineas = rl[Symbol.asyncIterator]();

/** Pide un texto sin mostrarlo en pantalla. */
async function preguntarOculto(texto: string): Promise<string> {
  ocultar = false;
  process.stdout.write(texto);
  ocultar = true;
  // Ignora líneas vacías (p. ej. el Enter que lanzó el comando en Windows) y vuelve a esperar
  for (;;) {
    const { value, done } = await lineas.next();
    if (done) { ocultar = false; throw new Error("Entrada cancelada"); }
    if (String(value).length === 0) continue;
    ocultar = false;
    if (!process.stdin.isTTY) process.stdout.write("\n");
    return String(value);
  }
}

async function main() {
  const id = (process.argv[2] ?? "").trim().toLowerCase();
  if (!id) throw new Error("Indica el usuario o correo: bun scripts/restablecer-password.ts iker");

  const u = id.includes("@")
    ? await db.usuario.findFirst({ where: { email: { equals: id, mode: "insensitive" } } })
    : await db.usuario.findUnique({ where: { usuario: id } });
  if (!u) throw new Error(`No existe el usuario "${id}"`);

  console.log(`Usuario: ${u.usuario} · ${u.nombre} · ${u.rol}`);
  const nueva = await preguntarOculto("Nueva contraseña (no se verá al escribir): ");
  const problema = problemaPassword(nueva);
  if (problema) throw new Error(`Contraseña no válida: ${problema}`);
  const repetida = await preguntarOculto("Repite la contraseña: ");
  if (repetida !== nueva) throw new Error("Las contraseñas no coinciden");

  await db.$transaction([
    db.usuario.update({
      where: { id: u.id },
      data: { passwordHash: await hashPassword(nueva), debeCambiarPassword: false, intentosFallidos: 0, bloqueadoHasta: null, activo: true },
    }),
    db.sesion.deleteMany({ where: { usuarioId: u.id } }),
  ]);
  console.log("✓ Contraseña cambiada. Ya puedes entrar en /login con tu usuario o tu correo.");
}

main()
  .catch((e) => { console.error("✗", e instanceof Error ? e.message : e); process.exitCode = 1; })
  .finally(() => { rl.close(); void db.$disconnect(); });
