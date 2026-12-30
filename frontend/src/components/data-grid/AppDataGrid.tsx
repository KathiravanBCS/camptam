import { DataGrid, type DataGridProps } from '@kvmb/react-data-grid';
import type { RowData } from '@tanstack/react-table';
import { pageSizeOptions } from '@/components/data-grid/pageSizeOptions';

/**
 * The app's one table component: @kvmb/react-data-grid with the defaults every list shares
 * (border, sticky header, sorting, paging, column controls, CSV export). Never add another table
 * library; pass any DataGrid prop to change a default for one screen.
 *
 * Server lists pass `manualPagination`, `manualSorting`, `rowCount` and handle the query in
 * `onQueryChange` (see features/contacts/pages/ContactsPage.tsx).
 */
export function AppDataGrid<TData extends RowData>(props: DataGridProps<TData>) {
  return (
    <DataGrid<TData>
      withBorder
      stickyHeader
      highlightOnHover
      enableSorting
      enablePagination
      enableColumnResizing
      enableHiding
      enableDensityToggle
      enableExport
      defaultDensity="compact"
      pageSizeOptions={pageSizeOptions}
      {...props}
    />
  );
}
