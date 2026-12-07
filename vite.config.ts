import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 部署到 GitHub Pages 子路径时使用：VITE_BASE=/autobook/ npm run build
  base: process.env.VITE_BASE || '/',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1200,
  },
});
