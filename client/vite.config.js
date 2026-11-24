// Vite build/dev-server config for the React client: React plugin, Tailwind CSS plugin
// and the fixed dev port 5173 (CLIENT_URL in server/.env expects it).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true, // CLIENT_URL in server/.env expects this port
  },
});
