import { ConflictException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';

export const PrismaErrorCode = {
  UniqueConstraintViolation: 'P2002',
  TransactionConflict: 'P2034',
} as const;

export function isPrismaError(
  error: unknown,
  code: string,
): error is Prisma.PrismaClientKnownRequestError {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

/**
 * Options for transactions whose checks must not race each other (for example "the category has no
 * products" while another request adds one). Serializable can abort one of two competing requests
 * with P2034, which withConflictMapping() turns into a 409.
 */
export const serializableTransaction = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  maxWait: 5000,
  timeout: 15000,
} as const;

/**
 * Runs a database write and answers 409 with `message` when it lost a race: a unique index was hit
 * by a concurrent request (P2002) or the serializable transaction was aborted (P2034).
 */
export async function withConflictMapping<T>(
  work: () => Promise<T>,
  message: string,
): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (
      isPrismaError(error, PrismaErrorCode.UniqueConstraintViolation) ||
      isPrismaError(error, PrismaErrorCode.TransactionConflict)
    ) {
      throw new ConflictException(message);
    }

    throw error;
  }
}
