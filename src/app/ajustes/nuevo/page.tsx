"use client";
import { AppShell } from "@/components/lem/app-shell";
import { DocumentoOperacion } from "@/components/lem/documento-operacion";

export default function Page() {
  return (
    <AppShell>
      <DocumentoOperacion clase="ajustes" />
    </AppShell>
  );
}
