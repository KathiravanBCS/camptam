/** class-transformer helper: trims strings and leaves other values for the validators to reject. */
export const trimString = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Like trimString, but an empty string becomes undefined ("not set"). */
export const trimToUndefined = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() || undefined : value;
