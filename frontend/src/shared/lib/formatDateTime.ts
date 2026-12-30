import dayjs from 'dayjs';

/** "30 Dec 2026, 6:45 pm". */
export function formatDateTime(value: string | Date | null | undefined): string {
  return value ? dayjs(value).format('D MMM YYYY, h:mm a') : '';
}
