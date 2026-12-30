import dayjs from 'dayjs';

/** "30 Dec 2026", the date style used across the app (Indian day-month order). */
export function formatDate(value: string | Date | null | undefined): string {
  return value ? dayjs(value).format('D MMM YYYY') : '';
}
