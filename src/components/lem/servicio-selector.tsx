"use client";
// Selector en cascada del catálogo de servicios: Nivel 1 › Nivel 2 › Nivel 3…
import { useMemo } from "react";
import { selectCorp } from "@/components/lem/corp";

export interface ServicioNodo {
  id: string;
  obraId: string;
  parentId: string | null;
  nombre: string;
  nivel: number;
  activo: boolean;
}

/** Cadena de ids desde la raíz hasta `id`. */
export function cadenaServicio(porId: Map<string, ServicioNodo>, id: string | null | undefined): ServicioNodo[] {
  const out: ServicioNodo[] = [];
  let n = id ? porId.get(id) : undefined;
  while (n && out.length < 10) { out.unshift(n); n = n.parentId ? porId.get(n.parentId) : undefined; }
  return out;
}

export function ServicioSelector({
  servicios, obraId, value, onChange, disabled,
}: {
  servicios: ServicioNodo[];
  obraId: string | undefined;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const porId = useMemo(() => new Map(servicios.map((s) => [s.id, s])), [servicios]);
  const deObra = useMemo(() => servicios.filter((s) => s.obraId === obraId), [servicios, obraId]);
  const cadena = cadenaServicio(porId, value);

  if (!obraId) return <select className={selectCorp} disabled><option>Elige primero el almacén</option></select>;
  if (deObra.length === 0) return <select className={selectCorp} disabled><option>Esta obra no tiene servicios en el catálogo</option></select>;

  // Un desplegable por nivel: el siguiente aparece si el elegido tiene hijos
  const niveles: { padre: string | null; elegido: string }[] = [{ padre: null, elegido: cadena[0]?.id ?? "" }];
  for (let i = 0; i < cadena.length; i++) {
    const hijos = deObra.some((s) => s.parentId === cadena[i].id && s.activo);
    if (hijos) niveles.push({ padre: cadena[i].id, elegido: cadena[i + 1]?.id ?? "" });
  }

  return (
    <div className="flex flex-col gap-1.5">
      {niveles.map((n, i) => {
        const opciones = deObra.filter((s) => s.parentId === n.padre && (s.activo || s.id === n.elegido));
        return (
          <select
            key={`${n.padre ?? "raiz"}-${i}`}
            className={selectCorp}
            value={n.elegido}
            disabled={disabled}
            aria-label={`Servicio nivel ${i + 1}`}
            onChange={(e) => onChange(e.target.value || (n.padre ?? ""))}
          >
            <option value="">{i === 0 ? "Seleccionar servicio…" : `— Nivel ${i + 1} (opcional) —`}</option>
            {opciones.map((s) => <option key={s.id} value={s.id}>{s.nombre}{s.activo ? "" : " (inactivo)"}</option>)}
          </select>
        );
      })}
    </div>
  );
}
