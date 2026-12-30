import type { ReactNode } from 'react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { baseTheme, cssVariablesResolver } from '@/app/theme/baseTheme';

interface ThemeProviderProps {
  children: ReactNode;
}

/** Mantine theme for every screen; @kvmb/react-data-grid reads its look from this provider too. */
export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <MantineProvider
      theme={baseTheme}
      cssVariablesResolver={cssVariablesResolver}
      defaultColorScheme="auto"
    >
      <Notifications position="top-right" />
      {children}
    </MantineProvider>
  );
}
