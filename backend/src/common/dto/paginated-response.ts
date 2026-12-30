/** The shape of every paged list: one page of rows plus the total that matches the filters. */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
