import {
  Anchor,
  Badge,
  Button,
  InputWrapper,
  Paper,
  Title,
  Tooltip,
  createTheme,
  type CSSVariablesResolver,
  type MantineColorsTuple,
} from '@mantine/core';

/** Brand blue: buttons, links, the current menu item. */
const brand: MantineColorsTuple = [
  '#eaf1ff',
  '#d3e0ff',
  '#a5bffb',
  '#739cf8',
  '#4a7ef5',
  '#306bf4',
  '#2161f4',
  '#1d4ed8',
  '#1844c2',
  '#0e37a8',
];

/** Marigold accent (festive campaigns, highlights, tooltips). */
const marigold: MantineColorsTuple = [
  '#fff8e1',
  '#ffefcc',
  '#ffdd9b',
  '#ffca64',
  '#ffba38',
  '#ffb01b',
  '#ffab09',
  '#e39500',
  '#ca8400',
  '#af7100',
];

const systemFonts = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
// Noto Sans Tamil after Inter: Latin text uses Inter, Tamil script falls through to Noto.
const bodyFonts = `Inter, "Noto Sans Tamil", ${systemFonts}`;

export const baseTheme = createTheme({
  primaryColor: 'brand',
  primaryShade: { light: 7, dark: 6 },
  colors: { brand, marigold },
  fontFamily: bodyFonts,
  headings: {
    fontFamily: `"Plus Jakarta Sans", "Noto Sans Tamil", ${systemFonts}`,
    fontWeight: '700',
    // Display headings (28px and up) sit at line-height 1; smaller ones get a little air.
    sizes: {
      h1: { fontSize: '1.75rem', lineHeight: '1' },
      h2: { fontSize: '1.375rem', lineHeight: '1.25' },
      h3: { fontSize: '1.125rem', lineHeight: '1.3' },
      h4: { fontSize: '1rem', lineHeight: '1.4' },
      h5: { fontSize: '1rem', lineHeight: '1.4', fontWeight: '600' },
      h6: { fontSize: '1rem', lineHeight: '1.4', fontWeight: '600' },
    },
  },
  // Type scale: 1.125 steps from the 16px body. Below 14px is for badges and timestamps only.
  fontSizes: { xs: '0.8125rem', sm: '0.875rem', md: '1rem', lg: '1.125rem', xl: '1.25rem' },
  lineHeights: { xs: '1.4', sm: '1.5', md: '1.5', lg: '1.4', xl: '1.3' },
  // Spacing: a 4-point grid, so every gap in the app is 8, 12, 16, 24 or 32.
  spacing: { xs: '0.5rem', sm: '0.75rem', md: '1rem', lg: '1.5rem', xl: '2rem' },
  defaultRadius: 'md',
  radius: { xs: '0.25rem', sm: '0.375rem', md: '0.5rem', lg: '0.75rem', xl: '1rem' },
  components: {
    Button: Button.extend({ defaultProps: { size: 'md', fw: 600 } }),
    Paper: Paper.extend({ defaultProps: { radius: 'lg' } }),
    Anchor: Anchor.extend({ defaultProps: { underline: 'hover' } }),
    // Badges are labels, not buttons: neutral unless they carry a status.
    Badge: Badge.extend({ defaultProps: { color: 'gray', radius: 'sm', variant: 'light' } }),
    // Helper text goes under the input, so fields with and without it line up.
    InputWrapper: InputWrapper.extend({
      defaultProps: { inputWrapperOrder: ['label', 'input', 'description', 'error'] },
    }),
    Title: Title.extend({ defaultProps: { c: 'var(--app-color-heading)' } }),
    Tooltip: Tooltip.extend({
      defaultProps: { withArrow: true, multiline: true, maw: 280, openDelay: 150 },
    }),
  },
});

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: {
    // Mantine's default grey fails 4.5:1 on white; this slate passes on white and on the page tint.
    '--mantine-color-dimmed': '#536074',
    '--app-color-border': '#e2e8f0',
    '--app-color-heading': '#0f172a',
    '--app-color-muted': '#475569',
    '--app-color-selected': 'var(--mantine-color-brand-0)',
    '--app-color-hover': '#f1f5f9',
    '--app-color-surface': '#f8fafc',
  },
  dark: {
    '--mantine-color-dimmed': 'var(--mantine-color-dark-2)',
    '--app-color-border': 'var(--mantine-color-dark-4)',
    '--app-color-heading': 'var(--mantine-color-gray-0)',
    '--app-color-muted': 'var(--mantine-color-dark-1)',
    '--app-color-selected': 'rgba(48, 107, 244, 0.18)',
    '--app-color-hover': 'var(--mantine-color-dark-6)',
    '--app-color-surface': 'var(--mantine-color-dark-8)',
  },
});
