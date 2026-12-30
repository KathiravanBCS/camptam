// Run with `npm test` (Node's built-in test runner; Node 24 imports the TypeScript module directly).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { maxRouteId, parseRouteId } from '../src/shared/lib/parseRouteId.ts';

describe('parseRouteId', () => {
  for (const [value, expected] of [
    ['1', 1],
    ['2', 2],
    ['42', 42],
    ['2147483647', maxRouteId],
  ]) {
    it(`accepts ${JSON.stringify(value)}`, () => {
      assert.equal(parseRouteId(value), expected);
    });
  }

  for (const value of [
    undefined,
    '',
    '0',
    '-1',
    '+1',
    '01',
    '1.5',
    '1.0',
    '1e3',
    '0x1',
    ' 1',
    '1 ',
    '1\n',
    '١',
    '１',
    'Infinity',
    '2147483648',
    '9007199254740993',
    'abc',
    'da71d585-1257-4b42-9857-1d9375ce68c4',
    '123e4567-e89b-12d3-a456-426614174000',
  ]) {
    it(`rejects ${JSON.stringify(value)}`, () => {
      assert.equal(parseRouteId(value), null);
    });
  }
});
