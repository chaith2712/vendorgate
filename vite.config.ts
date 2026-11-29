import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` -> dist/index.html (single self-contained file, easy to host anywhere)
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  test: { environment: 'node', include: ['src/**/__tests__/**/*.test.ts'] },
});
