import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In dev, the browser talks only to Vite (port 5173). Vite forwards /api and /ws
// to the backend (port 4000), so it is all one origin and no CORS setup is needed.
// In production, Express serves the built app itself, so it is one origin there too.
const BACKEND = 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': BACKEND,
      '/ws': { target: BACKEND, ws: true },
    },
  },
});
