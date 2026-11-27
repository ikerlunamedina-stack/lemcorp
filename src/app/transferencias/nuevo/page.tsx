"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/lem/app-shell";
import { DocumentoOperacion } from "@/components/lem/documento-operacion";

// ?tipo=CONSIGNACION_ENTREGADA&destino=<almacén>&origen=<almacén>  (p. ej. desde "Pedir reabastecimiento")
function Nueva() {
  const q = useSearchParams();
  return (
    <DocumentoOperacion
      clase="transferencias"
      inicial={{ tipoOperacion: q.get("tipo") ?? undefined, origenId: q.get("origen") ?? undefined, destinoId: q.get("destino") ?? undefined }}
    />
  );
}

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <Nueva />
      </Suspense>
    </AppShell>
  );
}
