import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Keep dev logs quiet — query logging is too noisy.
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['error', 'warn'],
    // Neon (serverless) tiene latencia alta: el límite por defecto de 5 s cortaba transacciones válidas
    // (crear un documento con su numeración). Las que mueven stock ya pedían 30 s explícitamente.
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db