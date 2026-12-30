// Run with `npm test` (Node's built-in test runner; Node 24 imports the TypeScript module directly).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultContactsQuery,
  readContactsQuery,
  writeContactsQuery,
} from '../src/features/contacts/contactsQuery.ts';

describe('readContactsQuery', () => {
  it('uses the defaults for an empty URL', () => {
    assert.deepEqual(readContactsQuery(new URLSearchParams()), {
      ...defaultContactsQuery,
      q: undefined,
      contactStatus: undefined,
    });
  });

  it('reads valid values', () => {
    const query = readContactsQuery(
      new URLSearchParams('q=madurai&status=bounced&sort=firstName&order=asc&page=3&pageSize=50'),
    );
    assert.deepEqual(query, {
      q: 'madurai',
      contactStatus: 'bounced',
      sort: 'firstName',
      order: 'asc',
      page: 3,
      pageSize: 50,
    });
  });

  it('ignores invalid values', () => {
    const query = readContactsQuery(
      new URLSearchParams('status=NOPE&sort=password&order=up&page=1e3&pageSize=7'),
    );
    assert.equal(query.contactStatus, undefined);
    assert.equal(query.sort, 'createdDate');
    assert.equal(query.order, 'desc');
    assert.equal(query.page, 1);
    assert.equal(query.pageSize, 20);
  });
});

describe('writeContactsQuery', () => {
  it('leaves defaults out of the URL', () => {
    assert.equal(writeContactsQuery(defaultContactsQuery).toString(), '');
  });

  it('round-trips a query', () => {
    const query = { ...defaultContactsQuery, q: 'kavya', contactStatus: 'subscribed', page: 2 };
    assert.deepEqual(readContactsQuery(writeContactsQuery(query)), query);
  });
});
