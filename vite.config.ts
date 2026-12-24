import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { createNodeSqliteAdapter } from './worker/localSqlite.ts';
import { handleApiRequest } from './worker/router.ts';

function computeDataHashes(rootDir: string): Record<string, string> {
  const dataDir = path.resolve(rootDir, 'public/data');
  const hashes: Record<string, string> = {};
  if (!fs.existsSync(dataDir)) return hashes;
  const files = fs
    .readdirSync(dataDir)
    .filter((name) => name.endsWith('.json'))
    .sort();
  for (const fileName of files) {
    const filePath = path.join(dataDir, fileName);
    const hash = crypto
      .createHash('sha256')
      .update(fs.readFileSync(filePath))
      .digest('hex')
      .slice(0, 10);
    hashes[`data/${fileName}`] = hash;
  }
  return hashes;
}

const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB for lectures with inline base64 images

async function readNodeRequestBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error('Request payload exceeds 25 MB limit.');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function clinicalBoxApiMiddleware(
  rootDir: string,
  envVars: Record<string, string>
): Plugin {
  let sqliteHandle: ReturnType<typeof createNodeSqliteAdapter> | null = null;

  const getEnvValue = (key: string): string => {
    const fromProc = process.env[key];
    if (typeof fromProc === 'string' && fromProc.trim()) return fromProc.trim();
    const fromDotEnv = envVars[key];
    return typeof fromDotEnv === 'string' ? fromDotEnv.trim() : '';
  };

  const getDb = () => {
    if (!sqliteHandle) {
      const configuredPath = getEnvValue('QBANK_SQLITE_PATH');
      const dbPath = configuredPath || path.resolve(rootDir, '.local-data/qbank.sqlite');
      sqliteHandle = createNodeSqliteAdapter(dbPath);
    }
    return sqliteHandle.db;
  };

  const loadStaticAsset = async (assetPath: string): Promise<string | null> => {
    const clean = assetPath.replace(/^\/+/, '').split('?')[0];
    const resolved = path.resolve(rootDir, 'public', clean);
    const publicRoot = path.resolve(rootDir, 'public');
    if (!resolved.startsWith(publicRoot + path.sep) && resolved !== publicRoot) {
      return null;
    }
    try {
      return await fs.promises.readFile(resolved, 'utf8');
    } catch {
      return null;
    }
  };

  const createMiddleware = () => {
    return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const reqUrl = req.url || '/';
      if (!reqUrl.startsWith('/api/')) {
        next();
        return;
      }

      try {
        const host = req.headers.host || 'localhost:3000';
        const protocol = (req.headers['x-forwarded-proto'] as string) || 'http';
        const fullUrl = `${protocol}://${host}${reqUrl}`;
        const method = (req.method || 'GET').toUpperCase();

        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (v === undefined) continue;
          if (Array.isArray(v)) {
            for (const item of v) headers.append(k, item);
          } else {
            headers.set(k, v);
          }
        }

        const hasBody = method !== 'GET' && method !== 'HEAD';
        const bodyBuf = hasBody ? await readNodeRequestBody(req) : undefined;
        const webRequest = new Request(fullUrl, {
          method,
          headers,
          body: hasBody ? new Uint8Array(bodyBuf!) : undefined,
        });

        const webResponse = await handleApiRequest(
          webRequest,
          {
            ADMIN_PASSCODE_HASH: getEnvValue('ADMIN_PASSCODE_HASH'),
            ADMIN_API_TOKEN: getEnvValue('ADMIN_API_TOKEN'),
            ADMIN_SESSION_SECRET: getEnvValue('ADMIN_SESSION_SECRET'),
          },
          getDb(),
          loadStaticAsset
        );

        res.statusCode = webResponse.status;
        const getSetCookie = (webResponse.headers as unknown as { getSetCookie?: () => string[] })
          .getSetCookie;
        const setCookies = typeof getSetCookie === 'function' ? getSetCookie.call(webResponse.headers) : [];
        webResponse.headers.forEach((value, key) => {
          if (key.toLowerCase() === 'set-cookie') return;
          res.setHeader(key, value);
        });
        if (setCookies.length > 0) {
          res.setHeader('Set-Cookie', setCookies);
        }

        const resBuf = Buffer.from(await webResponse.arrayBuffer());
        res.end(resBuf);
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : 'Local API middleware error',
          })
        );
      }
    };
  };

  return {
    name: 'clinical-box-api-middleware',
    configureServer(server) {
      server.middlewares.use(createMiddleware());
      server.httpServer?.once('close', () => {
        sqliteHandle?.close();
        sqliteHandle = null;
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware());
      server.httpServer?.once('close', () => {
        sqliteHandle?.close();
        sqliteHandle = null;
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const rootDir = import.meta.dirname;
  const loadedEnv = loadEnv(mode, rootDir, '');

  return {
    define: {
      __DATA_HASHES__: JSON.stringify(computeDataHashes(rootDir)),
    },
    plugins: [
      react(),
      tailwindcss(),
      clinicalBoxApiMiddleware(rootDir, loadedEnv),
      VitePWA({
        registerType: 'autoUpdate',
        includeManifestIcons: false,
        manifest: {
          id: '/',
          name: 'Clinical Box QBank',
          short_name: 'ClinicalBox',
          description: 'Offline-ready medical question bank with interactive MCQ practice, 3D written flashcards, and timed exams.',
          theme_color: '#092A4E',
          background_color: '#092A4E',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          categories: ['education', 'medical'],
          icons: [
            {
              src: '/pwa-icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/pwa-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          runtimeCaching: [
            {
              urlPattern: /\/api\/admin\/.*/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/api\/catalog\/version(?:\?.*)?$/,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/api\/catalog\/subjects.*$/,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'qbank-live-catalog-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/data\/.*\.json(?:\?.*)?$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'qbank-data-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 60,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.PWA_DEV === 'true',
          type: 'module',
        },
      }),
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
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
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
