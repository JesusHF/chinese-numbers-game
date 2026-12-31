import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  // Supertonic (Japanese TTS) loads Transformers.js lazily; pre-bundle it so the dev server
  // does not re-optimize and reload the page the first time a Japanese voice is used.
  optimizeDeps: { include: ['runonweb > @huggingface/transformers'] },
});
