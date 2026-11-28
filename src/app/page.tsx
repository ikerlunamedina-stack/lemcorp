"use client";

import { AppShell } from "@/components/lem/app-shell";
import { PanelInicio } from "@/components/lem/panel-inicio";

// Inicio con datos del sistema nuevo. El dashboard anterior sigue en /dashboard.
export default function Home() {
  return (
    <AppShell>
      <PanelInicio />
    </AppShell>
  );
}
