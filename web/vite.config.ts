import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const webRoot = fileURLToPath(new URL('.', import.meta.url));
const offchainLib = fileURLToPath(new URL('../offchain/lib', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * The shared EIP-712 module lives in offchain/lib so the browser and the Node
 * scripts cannot drift apart. Its `viem` import has to resolve to this app's
 * copy of viem, otherwise the page would bundle a second instance.
 */
const resolveSharedViem: Plugin = {
  name: 'tabproof-resolve-shared-viem',
  enforce: 'pre' as const,
  async resolveId(id: string, importer: string | undefined) {
    if (!importer || !importer.startsWith(offchainLib)) return null;
    if (id !== 'viem' && !id.startsWith('viem/')) return null;
    return this.resolve(id, `${webRoot}src/main.tsx`, { skipSelf: true });
  },
};

export default defineConfig({
  plugins: [react(), resolveSharedViem],
  // One .env.example at the repository root configures both web and offchain.
  // Vite only ever exposes VITE_ prefixed values to the browser bundle.
  envDir: repoRoot,
  resolve: {
    alias: {
      '@shared': offchainLib,
    },
    dedupe: ['viem', 'react', 'react-dom'],
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    fs: { allow: ['..'] },
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
  build: {
    // viem plus its account helpers is most of the bundle; splitting it keeps
    // the app chunk small and caching friendly.
    rollupOptions: {
      output: {
        manualChunks: {
          viem: ['viem', 'viem/accounts'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
});
