// Pure helper with a relative import, so `npm test` (plain Node) can load it without the @/ alias.
import {
  contactSortFields,
  contactStatuses,
  type ContactSortField,
  type ContactStatus,
  type ContactsQuery,
} from './types.ts';

export const defaultContactsQuery: ContactsQuery = {
  page: 1,
  pageSize: 20,
  sort: 'createdDate',
  order: 'desc',
};

// Same as the grid's pageSizeOptions; the backend accepts up to 100.
const allowedPageSizes = [20, 50, 100];

function readPositiveInt(value: string | null, fallback: number, max: number) {
  if (!value || !/^[1-9][0-9]{0,5}$/.test(value)) return fallback;
  return Math.min(Number(value), max);
}

/**
 * Turns the URL (`?q=madurai&status=bounced&sort=firstName&order=asc&page=2`) into a typed query.
 * Invalid values fall back to the defaults, so a hand-edited link never breaks the page.
 */
export function readContactsQuery(params: URLSearchParams): ContactsQuery {
  const sort = params.get('sort');
  const status = params.get('status');
  const pageSize = Number(params.get('pageSize'));
  const q = params.get('q')?.trim();

  return {
    page: readPositiveInt(params.get('page'), defaultContactsQuery.page, 100000),
    pageSize: allowedPageSizes.includes(pageSize) ? pageSize : defaultContactsQuery.pageSize,
    q: q ? q.slice(0, 100) : undefined,
    contactStatus: contactStatuses.includes(status as ContactStatus)
      ? (status as ContactStatus)
      : undefined,
    sort: contactSortFields.includes(sort as ContactSortField)
      ? (sort as ContactSortField)
      : defaultContactsQuery.sort,
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  };
}

/** The reverse of readContactsQuery: defaults are left out of the URL. */
export function writeContactsQuery(query: ContactsQuery): URLSearchParams {
  const params = new URLSearchParams();

  if (query.q) params.set('q', query.q);
  if (query.contactStatus) params.set('status', query.contactStatus);
  if (query.sort !== defaultContactsQuery.sort) params.set('sort', query.sort);
  if (query.order !== defaultContactsQuery.order) params.set('order', query.order);
  if (query.page !== defaultContactsQuery.page) params.set('page', String(query.page));
  if (query.pageSize !== defaultContactsQuery.pageSize)
    params.set('pageSize', String(query.pageSize));

  return params;
}
