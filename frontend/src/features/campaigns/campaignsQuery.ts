// Pure helper with a relative import, so `npm test` (plain Node) can load it without the @/ alias.
import {
  campaignSortFields,
  campaignStatuses,
  type CampaignSortField,
  type CampaignStatus,
  type CampaignsQuery,
} from './types.ts';

export const defaultCampaignsQuery: CampaignsQuery = {
  page: 1,
  pageSize: 20,
  sort: 'createdDate',
  order: 'desc',
};

const allowedPageSizes = [20, 50, 100];

/** The URL (`?q=diwali&status=draft&sort=campaignName&order=asc`) as a typed query. */
export function readCampaignsQuery(params: URLSearchParams): CampaignsQuery {
  const sort = params.get('sort');
  const status = params.get('status');
  const page = params.get('page');
  const pageSize = Number(params.get('pageSize'));
  const q = params.get('q')?.trim();

  return {
    page: page && /^[1-9][0-9]{0,5}$/.test(page) ? Number(page) : defaultCampaignsQuery.page,
    pageSize: allowedPageSizes.includes(pageSize) ? pageSize : defaultCampaignsQuery.pageSize,
    q: q ? q.slice(0, 100) : undefined,
    status: campaignStatuses.includes(status as CampaignStatus)
      ? (status as CampaignStatus)
      : undefined,
    sort: campaignSortFields.includes(sort as CampaignSortField)
      ? (sort as CampaignSortField)
      : defaultCampaignsQuery.sort,
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  };
}

/** The reverse of readCampaignsQuery: defaults are left out of the URL. */
export function writeCampaignsQuery(query: CampaignsQuery): URLSearchParams {
  const params = new URLSearchParams();

  if (query.q) params.set('q', query.q);
  if (query.status) params.set('status', query.status);
  if (query.sort !== defaultCampaignsQuery.sort) params.set('sort', query.sort);
  if (query.order !== defaultCampaignsQuery.order) params.set('order', query.order);
  if (query.page !== defaultCampaignsQuery.page) params.set('page', String(query.page));
  if (query.pageSize !== defaultCampaignsQuery.pageSize)
    params.set('pageSize', String(query.pageSize));

  return params;
}
