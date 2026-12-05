"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/lem/app-shell";
import { DocumentoOperacion } from "@/components/lem/documento-operacion";

// ?desde=pistolear → viene de "Subir al sistema" en Pistolear series (productos y series ya puestos)
function Nueva() {
  const q = useSearchParams();
  return <DocumentoOperacion clase="recepciones" inicial={q.get("desde") === "pistolear" ? { pistoleo: true } : undefined} />;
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
