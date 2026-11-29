import { defineConfig } from 'vite';

export default defineConfig({
  base: '/static/react/',
  build: {
    outDir: '../static/react',
    emptyOutDir: true,
  },
});
