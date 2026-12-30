import { slugify } from './slug';

describe('slugify', () => {
  it.each([
    ['Meena Stores & Co.', 'meena-stores-co'],
    ['  Café  Madurai ', 'cafe-madurai'],
    ['தமிழ்', 'organization'],
    ['---', 'organization'],
  ])('%p -> %p', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('keeps the slug short and free of a trailing hyphen', () => {
    const slug = slugify(`${'a'.repeat(59)} b`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith('-')).toBe(false);
  });
});
