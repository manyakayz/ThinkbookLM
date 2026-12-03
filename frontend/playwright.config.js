import { defineConfig } from '@playwright/test';

// E2E runs against an ISOLATED stack, never the development servers/data:
//   - backend on :8100 using the dedicated *_test PostgreSQL database, a temp
//     ChromaDB dir and a temp uploads dir (see backend/scripts/run_e2e_backend.py)
//   - frontend dev server on :5174 proxied to that backend
//   - a deterministic fake Ollama on :11435 (set E2E_REAL_OLLAMA=1 to use the
//     real Ollama instead; then the fake server is not started)
// reuseExistingServer is false on purpose so a running dev stack is never reused.
// Env: E2E_PYTHON (python executable with backend deps, default "python"),
//      TEST_POSTGRES_DSN (default postgresql://thinkbook:thinkbook@localhost:5432/thinkbook_lm_test)
const PY = process.env.E2E_PYTHON || 'python';
const realOllama = !!process.env.E2E_REAL_OLLAMA;

const servers = [];
if (!realOllama) {
  servers.push({
    command: `${PY} -m tests.support.fake_ollama --port 11435`,
    cwd: '../backend',
    url: 'http://127.0.0.1:11435/api/tags',
    reuseExistingServer: false,
    timeout: 30000,
  });
}
servers.push(
  {
    command: `${PY} -m scripts.run_e2e_backend --port 8100`,
    cwd: '../backend',
    url: 'http://127.0.0.1:8100/health',
    reuseExistingServer: false,
    timeout: 90000,
    env: realOllama ? { E2E_OLLAMA_BASE_URL: 'http://localhost:11434' } : {},
  },
  {
    command: 'npx vite --port 5174 --strictPort',
    url: 'http://localhost:5174',
    reuseExistingServer: false,
    timeout: 60000,
    env: { VITE_API_PROXY_TARGET: 'http://127.0.0.1:8100' },
  },
);

export default defineConfig({
  testDir: './e2e',
  timeout: 180000,
  expect: { timeout: 60000 },
  use: {
    baseURL: 'http://localhost:5174',
    headless: true,
    viewport: { width: 1280, height: 800 },
  },
  retries: 0,
  workers: 1,
  webServer: servers,
});
