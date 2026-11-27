import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    target: 'chrome120',
    rollupOptions: {
      input: {
        popup: path('popup.html'),
        options: path('options.html'),
        dashboard: path('dashboard.html'),
        background: path('src/background/index.ts'),
      },
      output: {
        entryFileNames: (entry) =>
          entry.name === 'background'
            ? 'background.js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
});
