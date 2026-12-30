import { Prisma, type PrismaClient } from "@prisma/client";

/** Runs a serializable transaction again when PostgreSQL reports a conflict. */
export async function serializableWithRetry<T>(
  db: PrismaClient,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
  options: { timeout?: number } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await db.$transaction(action, {
        ...options,
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      const conflict =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034";
      if (!conflict || attempt === 5) throw error;
      // A random pause keeps rivals from colliding again at the same moment.
      await new Promise((resolve) =>
        setTimeout(resolve, Math.random() * 50 * attempt),
      );
    }
  }
}
