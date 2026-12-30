import { formatUniqueCode } from './unique-code.service';

describe('formatUniqueCode', () => {
  it('pads to the configured length', () => {
    expect(formatUniqueCode('USER', 1, 4)).toBe('USER0001');
    expect(formatUniqueCode('ORG', 42, 4)).toBe('ORG0042');
  });

  it('never truncates a number that outgrew the length', () => {
    expect(formatUniqueCode('CAMP', 12345, 4)).toBe('CAMP12345');
  });
});
