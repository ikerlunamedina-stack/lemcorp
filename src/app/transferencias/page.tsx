"use client";
import { AppShell } from "@/components/lem/app-shell";
import { ListaDocumentos } from "@/components/lem/lista-documentos";

export default function Page() {
  return (
    <AppShell>
      <ListaDocumentos clase="transferencias" />
    </AppShell>
  );
}
