import { createD1Adapter, type D1DatabaseLike } from './db.ts';
import type { AuthEnv } from './auth.ts';
import { handleApiRequest } from './router.ts';

interface AssetsBinding {
  fetch(request: Request | string): Promise<Response>;
}

export interface WorkerEnv extends AuthEnv {
  QBANK_DB: D1DatabaseLike;
  ASSETS: AssetsBinding;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const db = createD1Adapter(env.QBANK_DB);
      const loadStaticAsset = async (assetPath: string): Promise<string | null> => {
        const clean = assetPath.replace(/^\/+/, '');
        const assetUrl = new URL(`/${clean}`, url.origin).toString();
        const res = await env.ASSETS.fetch(assetUrl);
        if (!res.ok) return null;
        return await res.text();
      };
      return handleApiRequest(request, env, db, loadStaticAsset);
    }
    return env.ASSETS.fetch(request);
  },
};
