import type { Metadata } from "next";
import { PaginaLegal } from "@/components/lem/landing/pagina-legal";

export const metadata: Metadata = { title: "Política de privacidad — LEMCORP" };

export default function PrivacidadPage() {
  return (
    <PaginaLegal titulo="Política de privacidad" actualizado="29 de noviembre de 2026">
      <section>
        <p>
          Esta política explica qué datos personales trata LEMCORP, para qué y cómo puedes ejercer tus derechos, de acuerdo con la
          Ley N.º 29733, Ley de Protección de Datos Personales del Perú, y su reglamento.
        </p>
      </section>
      <section>
        <h2>1. Qué datos tratamos</h2>
        <ul>
          <li><b>Usuarios del sistema:</b> nombre, usuario, correo (si se registra), rol y almacén asignado, y registros de acceso.</li>
          <li><b>Técnicos y contratistas:</b> nombre, documento de identidad (si se registra) y el material que tienen asignado.</li>
          <li><b>Clientes finales de las órdenes de trabajo:</b> nombre, documento, dirección y datos del acta de instalación que registre el Cliente.</li>
          <li><b>Datos operativos:</b> productos, series de equipos, stock y documentos de movimiento.</li>
        </ul>
      </section>
      <section>
        <h2>2. Para qué los usamos</h2>
        <ul>
          <li>Prestar el servicio: registrar y controlar el inventario y las liquidaciones del Cliente.</li>
          <li>Seguridad: identificar a cada Usuario, controlar permisos y dejar constancia de quién hizo cada operación.</li>
          <li>Soporte y mejora del sistema.</li>
        </ul>
        <p>No vendemos ni cedemos datos personales a terceros con fines comerciales.</p>
      </section>
      <section>
        <h2>3. Quién es responsable</h2>
        <p>
          La empresa que contrata LEMCORP (el Cliente) decide qué datos registra y es la responsable de esos datos frente a sus
          trabajadores y clientes. LEMCORP actúa como encargado del tratamiento: los procesa por cuenta del Cliente y solo para prestar el servicio.
        </p>
      </section>
      <section>
        <h2>4. Dónde se guardan y por cuánto tiempo</h2>
        <p>
          Los datos se almacenan en servidores de proveedores de infraestructura en la nube, que pueden estar fuera del Perú, con medidas de
          seguridad como conexiones cifradas y contraseñas protegidas. Se conservan mientras el Cliente use el servicio y, después, el tiempo
          necesario para cumplir obligaciones legales o hasta que el Cliente solicite su eliminación.
        </p>
      </section>
      <section>
        <h2>5. Tus derechos</h2>
        <p>
          Puedes solicitar el acceso, la rectificación, la cancelación o la oposición al tratamiento de tus datos (derechos ARCO).
          Si eres trabajador o cliente de una empresa que usa LEMCORP, dirige tu solicitud primero a esa empresa; nosotros la apoyaremos para atenderla.
        </p>
      </section>
      <section>
        <h2>6. Cookies</h2>
        <p>
          Usamos una cookie propia y necesaria para mantener tu sesión iniciada. No usamos cookies de publicidad.
        </p>
      </section>
      <section>
        <h2>7. Cambios</h2>
        <p>Podemos actualizar esta política; la fecha de arriba indica la última versión.</p>
      </section>
    </PaginaLegal>
  );
}
