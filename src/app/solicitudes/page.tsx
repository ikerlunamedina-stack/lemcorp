"use client";
// Mis solicitudes (técnico): lo que pidió al almacén. Por recibir → confirma que lo recibió; en revisión → puede cancelar.
import Link from "next/link";
import { ArrowLeft, PackagePlus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/lem/app-shell";
import { useAuth } from "@/components/lem/auth-provider";
import { EsqueletoLista } from "@/components/lem/esqueleto";
import { DialogoReabastecimiento, ListaSolicitudes, useReabastecimiento } from "@/components/lem/reabastecimiento-tecnico";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function MisSolicitudesPage() {
  const { usuario } = useAuth();
  const esTecnico = usuario?.rol === "TECNICO";
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-3">
        {esTecnico || !usuario ? <Contenido /> : (
          <p className="py-10 text-center text-[13px] text-muted-foreground">
            Aquí cada técnico ve las solicitudes que envió al almacén. Para revisarlas como almacén entra a <Link href="/transferencias" className="font-medium text-primary hover:underline">Transferencias</Link>.
          </p>
        )}
      </div>
    </AppShell>
  );
}

function Contenido() {
  const { datos, cargar, cargando } = useReabastecimiento();
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <div className="mb-4 flex items-start gap-2">
        <Link href="/tecnico" className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Volver">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-[17px] font-semibold leading-tight">Mis solicitudes</h1>
          <p className="text-[12px] text-muted-foreground">Solicitudes que enviaste al almacén</p>
        </div>
        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => cargar()} aria-label="Actualizar" title="Actualizar">
          <RefreshCw className={cn("h-4 w-4", cargando && "animate-spin")} />
        </Button>
      </div>
      <Button className="mb-4 h-10 w-full" onClick={() => setAbierto(true)}><PackagePlus className="h-4 w-4" /> Pedir reabastecimiento</Button>
      {datos ? <ListaSolicitudes entregas={datos.entregas} onCambio={cargar} /> : <EsqueletoLista filas={3} alto="h-24" />}
      <DialogoReabastecimiento abierto={abierto} onCerrar={() => setAbierto(false)} onEnviado={cargar} />
    </>
  );
}
