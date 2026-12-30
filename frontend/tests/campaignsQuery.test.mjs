// Run with `npm test` (Node's built-in test runner; Node 24 imports the TypeScript module directly).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  defaultCampaignsQuery,
  readCampaignsQuery,
  writeCampaignsQuery,
} from '../src/features/campaigns/campaignsQuery.ts';

describe('readCampaignsQuery', () => {
  it('uses the defaults for an empty URL', () => {
    assert.deepEqual(readCampaignsQuery(new URLSearchParams()), {
      ...defaultCampaignsQuery,
      q: undefined,
      status: undefined,
    });
  });

  it('reads valid values and ignores invalid ones', () => {
    assert.deepEqual(
      readCampaignsQuery(
        new URLSearchParams(
          'q=diwali&status=processing&sort=campaignName&order=asc&page=2&pageSize=50',
        ),
      ),
      {
        q: 'diwali',
        status: 'processing',
        sort: 'campaignName',
        order: 'asc',
        page: 2,
        pageSize: 50,
      },
    );
    assert.deepEqual(
      readCampaignsQuery(new URLSearchParams('status=nope&sort=password&page=0&pageSize=7')),
      { ...defaultCampaignsQuery, q: undefined, status: undefined },
    );
  });
});

describe('writeCampaignsQuery', () => {
  it('leaves defaults out and round-trips the rest', () => {
    assert.equal(writeCampaignsQuery(defaultCampaignsQuery).toString(), '');

    const query = { ...defaultCampaignsQuery, q: 'a b', status: 'paused', page: 3, order: 'asc' };

    assert.deepEqual(readCampaignsQuery(writeCampaignsQuery(query)), query);
  });
});
