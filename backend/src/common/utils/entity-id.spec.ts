import { maxEntityId, parseEntityId } from './entity-id';

describe('parseEntityId', () => {
  it.each([
    ['1', 1],
    ['2', 2],
    ['42', 42],
    ['1000000', 1000000],
    ['2147483648', 2147483648],
    ['9007199254740991', maxEntityId],
  ])('accepts %p', (value, expected) => {
    expect(parseEntityId(value)).toBe(expected);
  });

  it.each([
    ['an empty string', ''],
    ['zero', '0'],
    ['a negative number', '-1'],
    ['a plus sign', '+1'],
    ['a leading zero', '01'],
    ['leading zeros', '0001'],
    ['a decimal', '1.5'],
    ['a zero fraction', '1.0'],
    ['exponent notation', '1e3'],
    ['hex', '0x1'],
    ['binary', '0b1'],
    ['a leading space', ' 1'],
    ['a trailing space', '1 '],
    ['a trailing newline', '1\n'],
    ['a tab', '\t1'],
    ['a digit group separator', '1_000'],
    ['a comma', '1,000'],
    ['non-ASCII digits', '١٢'],
    ['full-width digits', '１'],
    ['Infinity', 'Infinity'],
    ['NaN', 'NaN'],
    ['one above the safe range', '9007199254740992'],
    ['an unsafe integer', '9007199254740993'],
    ['a 17-digit number', '10000000000000000'],
    ['a UUID', 'da71d585-1257-4b42-9857-1d9375ce68c4'],
    [
      'a UUID that parseInt() reads as 123',
      '123e4567-e89b-12d3-a456-426614174000',
    ],
    [
      'a UUID that starts with digits only',
      '12345678-1234-1234-1234-123456789012',
    ],
    ['a number type', 1],
    ['a bigint', 1n],
    ['null', null],
    ['undefined', undefined],
    ['an array', ['1']],
    ['an object', { id: '1' }],
  ])('rejects %s', (_label, value) => {
    expect(parseEntityId(value)).toBeNull();
  });
});
