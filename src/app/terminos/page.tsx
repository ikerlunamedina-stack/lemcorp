import type { Metadata } from "next";
import { PaginaLegal } from "@/components/lem/landing/pagina-legal";

export const metadata: Metadata = { title: "Términos y condiciones — LEMCORP" };

export default function TerminosPage() {
  return (
    <PaginaLegal titulo="Términos y condiciones de uso" actualizado="29 de noviembre de 2026">
      <section>
        <h2>1. Qué es LEMCORP</h2>
        <p>
          LEMCORP es un sistema en línea de control de almacén para contratas: registra recepciones, transferencias a almacenes
          y cuadrillas, salidas, ajustes y liquidaciones por orden de trabajo (SOT). Estos términos regulan el uso del sistema por
          parte de la empresa que lo contrata (el &quot;Cliente&quot;) y de las personas a las que el Cliente da acceso (los &quot;Usuarios&quot;).
        </p>
      </section>
      <section>
        <h2>2. Cuentas y accesos</h2>
        <ul>
          <li>Las cuentas las crea el administrador del Cliente. Cada Usuario es responsable de guardar su contraseña y de lo que se haga con su cuenta.</li>
          <li>El Cliente decide el rol de cada Usuario (administrador, logística, almacenero, técnico o consulta) y puede desactivarlo en cualquier momento.</li>
          <li>Si sospechas que alguien usa tu cuenta, cambia tu contraseña y avisa a tu administrador.</li>
        </ul>
      </section>
      <section>
        <h2>3. Uso permitido</h2>
        <p>El sistema se usa solo para la gestión del inventario y las operaciones del Cliente. No está permitido:</p>
        <ul>
          <li>Intentar acceder a datos de otras empresas o a funciones que tu rol no permite.</li>
          <li>Cargar información falsa, de terceros sin autorización, o contenido ilegal.</li>
          <li>Interferir con el funcionamiento del sistema (ataques, sobrecarga intencional o ingeniería inversa).</li>
        </ul>
      </section>
      <section>
        <h2>4. Datos del Cliente</h2>
        <p>
          Los datos que el Cliente registra (productos, stock, documentos, técnicos, clientes finales, actas) le pertenecen.
          LEMCORP los trata solo para prestar el servicio, según la <a href="/privacidad" className="underline">Política de privacidad</a>.
          Cada empresa solo ve su propia información.
        </p>
      </section>
      <section>
        <h2>5. Disponibilidad y respaldo</h2>
        <p>
          Trabajamos para que el sistema esté disponible y los datos se respalden de forma periódica, pero no podemos garantizar
          un funcionamiento sin interrupciones. Recomendamos exportar periódicamente la información importante desde las opciones
          de exportación del sistema.
        </p>
      </section>
      <section>
        <h2>6. Responsabilidad</h2>
        <p>
          LEMCORP es una herramienta de registro y control: las decisiones operativas (despachos, cobros a técnicos, conciliaciones con el
          operador) son responsabilidad del Cliente. LEMCORP no responde por pérdidas derivadas de datos mal registrados por los Usuarios
          ni por el uso indebido de las cuentas.
        </p>
      </section>
      <section>
        <h2>7. Suspensión y fin del servicio</h2>
        <p>
          Podemos suspender cuentas que incumplan estos términos. Si el Cliente deja de usar el servicio, puede solicitar una exportación
          de sus datos antes de que se eliminen.
        </p>
      </section>
      <section>
        <h2>8. Cambios y ley aplicable</h2>
        <p>
          Podemos actualizar estos términos; la fecha de arriba indica la última versión. Estos términos se rigen por las leyes de la
          República del Perú.
        </p>
      </section>
    </PaginaLegal>
  );
}
