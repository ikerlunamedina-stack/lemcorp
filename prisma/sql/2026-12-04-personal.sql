-- Sección Personal (04/12/2026): horarios del equipo por rol/persona y marcas de asistencia.
-- Solo AGREGA dos tablas nuevas (no toca ninguna existente). Aplicar con:
--   bunx prisma db execute --file prisma/sql/2026-12-04-personal.sql --schema prisma/schema.prisma
BEGIN;
-- CreateTable
CREATE TABLE IF NOT EXISTS "HorarioEquipo" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "rol" TEXT,
    "usuarioId" TEXT,
    "tipo" TEXT NOT NULL,
    "dias" INTEGER[],
    "horaInicio" TEXT NOT NULL,
    "horaFin" TEXT NOT NULL,
    "tolerancia" INTEGER NOT NULL DEFAULT 5,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HorarioEquipo_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE IF NOT EXISTS "Asistencia" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dia" TEXT NOT NULL,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "precision" DOUBLE PRECISION,
    "minutosTarde" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Asistencia_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX IF NOT EXISTS "HorarioEquipo_empresaId_idx" ON "HorarioEquipo"("empresaId");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Asistencia_empresaId_dia_idx" ON "Asistencia"("empresaId", "dia");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Asistencia_usuarioId_dia_idx" ON "Asistencia"("usuarioId", "dia");
COMMIT;
