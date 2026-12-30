// Pure helper with a relative import, so `npm test` (plain Node) can load it without the @/ alias.
import {
  templateCategories,
  templateSortFields,
  templateStatuses,
  type TemplateCategory,
  type TemplateSortField,
  type TemplateStatus,
  type TemplatesQuery,
} from './types.ts';

export const defaultTemplatesQuery: TemplatesQuery = {
  page: 1,
  pageSize: 20,
  sort: 'modifiedDate',
  order: 'desc',
};

const allowedPageSizes = [20, 50, 100];

/** The URL (`?q=diwali&status=active&sort=templateName&order=asc`) as a typed query. */
export function readTemplatesQuery(params: URLSearchParams): TemplatesQuery {
  const sort = params.get('sort');
  const status = params.get('status');
  const category = params.get('category');
  const page = params.get('page');
  const pageSize = Number(params.get('pageSize'));
  const q = params.get('q')?.trim();

  return {
    page: page && /^[1-9][0-9]{0,5}$/.test(page) ? Number(page) : defaultTemplatesQuery.page,
    pageSize: allowedPageSizes.includes(pageSize) ? pageSize : defaultTemplatesQuery.pageSize,
    q: q ? q.slice(0, 100) : undefined,
    status: templateStatuses.includes(status as TemplateStatus)
      ? (status as TemplateStatus)
      : undefined,
    category: templateCategories.includes(category as TemplateCategory)
      ? (category as TemplateCategory)
      : undefined,
    sort: templateSortFields.includes(sort as TemplateSortField)
      ? (sort as TemplateSortField)
      : defaultTemplatesQuery.sort,
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
  };
}

/** The reverse of readTemplatesQuery: defaults are left out of the URL. */
export function writeTemplatesQuery(query: TemplatesQuery): URLSearchParams {
  const params = new URLSearchParams();

  if (query.q) params.set('q', query.q);
  if (query.status) params.set('status', query.status);
  if (query.category) params.set('category', query.category);
  if (query.sort !== defaultTemplatesQuery.sort) params.set('sort', query.sort);
  if (query.order !== defaultTemplatesQuery.order) params.set('order', query.order);
  if (query.page !== defaultTemplatesQuery.page) params.set('page', String(query.page));
  if (query.pageSize !== defaultTemplatesQuery.pageSize)
    params.set('pageSize', String(query.pageSize));

  return params;
}
