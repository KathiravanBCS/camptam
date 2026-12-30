import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { parseEntityId } from '../utils/entity-id';

export const invalidEntityIdMessage =
  'Validation failed (a positive whole-number id is expected)';

/** Reads route parameter `name` as a numeric entity id (see parseEntityId), or answers 400. */
export function readEntityIdParam(params: unknown, name: string): number {
  const value =
    typeof params === 'object' && params !== null
      ? (params as Record<string, unknown>)[name]
      : undefined;
  const id = parseEntityId(value);

  if (id === null) {
    throw new BadRequestException(invalidEntityIdMessage);
  }

  return id;
}

/**
 * A numeric `:id` route parameter, parsed strictly from the raw URL segment.
 *
 * Deliberately a custom decorator rather than `@Param('id', SomePipe) id: number`: the global
 * ValidationPipe (`transform: true`) converts number-typed `@Param()` values with `+value` before
 * any parameter pipe runs, so "1e3" would arrive as 1000, " 1" and "0x1" as 1. The ValidationPipe
 * does not touch custom decorators, so this sees the string exactly as sent.
 */
export const EntityIdParam = createParamDecorator(
  (name: string | undefined, context: ExecutionContext): number =>
    readEntityIdParam(
      context.switchToHttp().getRequest<FastifyRequest>().params,
      name ?? 'id',
    ),
);
