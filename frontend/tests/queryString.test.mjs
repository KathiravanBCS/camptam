// Run with `npm test` (Node's built-in test runner; Node 24 imports the TypeScript module directly).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { withQuery } from '../src/shared/api/queryString.ts';

describe('withQuery', () => {
  it('appends the parameters to the endpoint', () => {
    assert.equal(
      withQuery('/contacts', { page: 2, pageSize: 20, sort: 'createdAt', order: 'desc' }),
      '/contacts?page=2&pageSize=20&sort=createdAt&order=desc',
    );
  });

  it('leaves out undefined, null and empty values', () => {
    assert.equal(
      withQuery('/contacts', { page: 1, q: undefined, category: null, status: '' }),
      '/contacts?page=1',
    );
  });

  it('keeps 0 and false, which are real values', () => {
    assert.equal(
      withQuery('/contacts', { minPrice: 0, inStock: false }),
      '/contacts?minPrice=0&inStock=false',
    );
  });

  it('encodes values', () => {
    assert.equal(withQuery('/contacts', { q: 'a&b c' }), '/contacts?q=a%26b+c');
  });

  it('returns the endpoint unchanged when nothing is left', () => {
    assert.equal(withQuery('/categories', {}), '/categories');
    assert.equal(withQuery('/categories', { q: undefined }), '/categories');
  });
});
