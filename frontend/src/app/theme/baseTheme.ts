import {
  Anchor,
  Badge,
  InputWrapper,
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
  },
  defaultRadius: 'md',
  components: {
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
    '--app-color-heading': '#0f172a',
    '--app-color-muted': '#475569',
    '--app-color-selected': 'var(--mantine-color-brand-0)',
    '--app-color-hover': '#f1f5f9',
    '--app-color-surface': '#f8fafc',
  },
  dark: {
    '--app-color-heading': 'var(--mantine-color-gray-0)',
    '--app-color-muted': 'var(--mantine-color-dark-1)',
    '--app-color-selected': 'rgba(48, 107, 244, 0.18)',
    '--app-color-hover': 'var(--mantine-color-dark-6)',
    '--app-color-surface': 'var(--mantine-color-dark-8)',
  },
});
