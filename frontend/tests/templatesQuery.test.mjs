import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultTemplatesQuery,
  readTemplatesQuery,
  writeTemplatesQuery,
} from '../src/features/templates/templatesQuery.ts';

describe('readTemplatesQuery', () => {
  it('uses the defaults for an empty URL', () => {
    assert.deepEqual(readTemplatesQuery(new URLSearchParams()), {
      ...defaultTemplatesQuery,
      q: undefined,
      status: undefined,
      category: undefined,
    });
  });

  it('reads valid values and ignores invalid ones', () => {
    const query = readTemplatesQuery(
      new URLSearchParams(
        'q=diwali&status=active&category=newsletter&sort=templateName&order=asc&page=2',
      ),
    );
    assert.equal(query.status, 'active');
    assert.equal(query.category, 'newsletter');
    assert.equal(query.sort, 'templateName');
    assert.equal(query.page, 2);

    const bad = readTemplatesQuery(
      new URLSearchParams('status=x&category=y&sort=password&page=1e3'),
    );
    assert.equal(bad.status, undefined);
    assert.equal(bad.category, undefined);
    assert.equal(bad.sort, 'modifiedDate');
    assert.equal(bad.page, 1);
  });
});

describe('writeTemplatesQuery', () => {
  it('leaves defaults out and round-trips', () => {
    assert.equal(writeTemplatesQuery(defaultTemplatesQuery).toString(), '');
    const query = { ...defaultTemplatesQuery, q: 'offer', status: 'draft', order: 'asc' };
    assert.deepEqual(readTemplatesQuery(writeTemplatesQuery(query)), {
      ...query,
      category: undefined,
    });
  });
});
