"use client";
import { use } from "react";
import { AppShell } from "@/components/lem/app-shell";
import { DocumentoOperacion } from "@/components/lem/documento-operacion";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <AppShell>
      <DocumentoOperacion key={id} clase="transferencias" id={id} />
    </AppShell>
  );
}
