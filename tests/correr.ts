// Corre todas las pruebas de integración (tests/*.test-integracion.ts) una por una y resume PASS / FAIL.
// Funciona igual en Windows, Mac y Linux. Termina con error si alguna comprobación falla.
//   bun run test:integracion
import { readdirSync } from "node:fs";
import { join } from "node:path";

const dir = import.meta.dir;
const archivos = readdirSync(dir).filter((f) => f.endsWith(".test-integracion.ts")).sort();
let totalPass = 0, totalFail = 0, conError = 0;

for (const f of archivos) {
  const p = Bun.spawnSync(["bun", "run", join(dir, f)], { stdout: "pipe", stderr: "pipe" });
  const salida = `${p.stdout.toString()}\n${p.stderr.toString()}`;
  const lineas = salida.split("\n");
  const pass = lineas.filter((l) => l.startsWith("PASS")).length;
  const fails = lineas.filter((l) => l.startsWith("FAIL"));
  totalPass += pass; totalFail += fails.length;
  if (p.exitCode !== 0) conError++;
  console.log(`${fails.length || p.exitCode !== 0 ? "✗" : "✓"} ${f.replace(".test-integracion.ts", "")}: ${pass} PASS · ${fails.length} FAIL${p.exitCode !== 0 ? ` · terminó con error (${p.exitCode})` : ""}`);
  for (const l of fails) console.log(`    ${l}`);
  if (p.exitCode !== 0) console.log(lineas.slice(-15).map((l) => `    ${l}`).join("\n"));
}

console.log(`\nTotal: ${totalPass} PASS · ${totalFail} FAIL${conError ? ` · ${conError} archivo(s) con error` : ""}`);
process.exit(totalFail || conError ? 1 : 0);
