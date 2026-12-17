import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

const directory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: path.join(directory, 'frontend'),
  base: './',
  plugins: [react()],
  build: {outDir: 'dist', emptyOutDir: true},
});
