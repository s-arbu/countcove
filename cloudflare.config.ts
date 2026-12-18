import { env } from 'node:process';
import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './src/index.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'countcove',
    compatibilityDate: '2026-12-10',
    entrypoint,
    workersDev: true,
    previewUrls: false,
    observability: { enabled: true, logs: { invocationLogs: false }, traces: { enabled: false } },
    env: {
      DB: bindings.d1({ id: env.COUNT_COVE_DB_ID ?? '9fb22697-77a1-4a14-9f47-a181bfdf013e' }),
      REQUEST_LIMIT: bindings.rateLimit({ namespace: '148719013', simple: { limit: 60, period: 10 } }),
      ADMIN_TOKEN: bindings.secret(),
    },
  },
});
