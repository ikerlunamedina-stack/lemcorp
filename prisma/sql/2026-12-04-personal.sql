-- Sección Personal (04/12/2026): horarios del equipo por rol/persona, marcas de asistencia, tareas con plazo y justificaciones.
-- Solo AGREGA tablas nuevas (no toca ninguna existente) y se puede correr más de una vez. Aplicar con:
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
-- CreateTable
CREATE TABLE IF NOT EXISTS "Tarea" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "asignadoId" TEXT NOT NULL,
    "creadoPorId" TEXT NOT NULL,
    "creadoPor" TEXT NOT NULL,
    "prioridad" TEXT NOT NULL DEFAULT 'MEDIA',
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "fechaLimite" TIMESTAMP(3),
    "nota" TEXT,
    "iniciadaEn" TIMESTAMP(3),
    "terminadaEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Tarea_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE IF NOT EXISTS "Justificacion" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "dia" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "revisadoPorId" TEXT,
    "revisadoPor" TEXT,
    "revisadoEn" TIMESTAMP(3),
    "respuesta" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Justificacion_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX IF NOT EXISTS "HorarioEquipo_empresaId_idx" ON "HorarioEquipo"("empresaId");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Asistencia_empresaId_dia_idx" ON "Asistencia"("empresaId", "dia");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Asistencia_usuarioId_dia_idx" ON "Asistencia"("usuarioId", "dia");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Tarea_empresaId_estado_idx" ON "Tarea"("empresaId", "estado");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Tarea_asignadoId_estado_idx" ON "Tarea"("asignadoId", "estado");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Justificacion_empresaId_estado_idx" ON "Justificacion"("empresaId", "estado");
-- CreateIndex
CREATE INDEX IF NOT EXISTS "Justificacion_usuarioId_dia_idx" ON "Justificacion"("usuarioId", "dia");
COMMIT;
