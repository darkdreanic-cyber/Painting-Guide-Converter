import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {defineConfig} from 'vite';

/** Which version this is: the commit it was built from and when, so it can be read off the page. */
function buildMark(): string {
  const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
  try {
    const commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore']}).toString().trim();
    return `${commit}, built ${when} UTC`;
  } catch {
    return `built ${when} UTC`;
  }
}

export default defineConfig(() => {
  return {
    define: {
      __BUILD_MARK__: JSON.stringify(buildMark()),
    },
    // Relative asset URLs so the build works from any sub-path (e.g. GitHub Pages /<repo>/).
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
