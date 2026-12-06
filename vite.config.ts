import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { normalizeApiBaseUrl } from './src/lib/apiConfig.ts';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiBaseUrl = normalizeApiBaseUrl(env.VITE_API_BASE_URL);
  const apiProxy = apiBaseUrl
    ? {
        '/api': {
          target: apiBaseUrl,
          changeOrigin: true,
        },
        '/live': {
          target: apiBaseUrl,
          ws: true,
          changeOrigin: true,
        },
      }
    : undefined;

  return {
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-firebase-core',
                test: /node_modules\/(@?firebase\/(app|auth|util|component|logger)|idb)/,
                priority: 30,
              },
              {
                name: 'vendor-firestore',
                test: /node_modules\/@?firebase\/firestore/,
                maxSize: 400000,
                priority: 35,
              },
              {
                name: 'vendor-firebase-extra',
                test: /node_modules\/@?firebase\/(storage|functions|app-check|analytics)/,
                priority: 30,
              },
              {
                name: 'vendor-charts',
                test: /node_modules\/(recharts|d3-|victory-vendor)/,
                priority: 30,
              },
              {
                name: 'vendor-maps',
                test: /node_modules\/@vis\.gl\/react-google-maps/,
                priority: 25,
              },
              {
                name: 'vendor-genai',
                test: /node_modules\/@google\/genai/,
                priority: 25,
              },
              {
                name: 'vendor-icons',
                test: /node_modules\/lucide-react/,
                priority: 20,
              },
              {
                name: 'vendor-react',
                test: /node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: apiProxy,
    },
    preview: {
      proxy: apiProxy,
    },
  };
});
