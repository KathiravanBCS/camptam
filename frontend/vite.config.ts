import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  envDir: 'src/config/environments',
  // strictPort: fail instead of silently picking another port, which would
  // break the backend CORS_ORIGINS match.
  server: { port: 3030, strictPort: true },
  preview: { port: 3030, strictPort: true },
  resolve: {
    tsconfigPaths: true,
    // One copy of Mantine, so the provider, the data grid and every component share one context.
    dedupe: ['@mantine/core', '@mantine/hooks', 'react', 'react-dom'],
  },
});
