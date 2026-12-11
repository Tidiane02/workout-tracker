import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

/**
 * Tiny offline plugin (no extra dependency): after the build, it writes sw.js with
 * the list of every emitted file so the whole app is precached on first visit.
 */
function serviceWorker(): Plugin {
  return {
    name: 'workout-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'icon.svg'];
      const assets = ['./', ...files, ...publicFiles].map((f) => (f === './' ? f : './' + f));
      const version = createHash('sha1').update(files.sort().join('|')).digest('hex').slice(0, 10);
      const template = readFileSync('src/sw-template.js', 'utf8');
      const source = template
        .replace('__VERSION__', version)
        .replace('__ASSETS__', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  // Single offline-cached bundle; Recharts accounts for most of it.
  build: { chunkSizeWarningLimit: 1000 },
});
