import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';
import { assertOwnedRuntime, includeInSnapshot, testPorts } from './environment.mjs';
import { copyWorkspaceManifests } from '../../tools/workspace/snapshot.mjs';
import { runNpm } from '../../tools/workspace/process.mjs';
import { cleanupAbandonedRuns } from './cleanup.mjs';

const e2e = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = path.resolve(e2e, '..');
const runtimeRoot = path.join(e2e, '.runtime');
const runId = `${Date.now()}-${randomBytes(4).toString('hex')}`;
const project = `orbita-e2e-${runId}`;
const runtime = path.join(runtimeRoot, runId);
const artifacts = path.join(e2e, 'artifacts', runId);
const ports = testPorts(process.env);
const probe = process.argv.includes('--probe-failure');
const localVite = process.env.E2E_LOCAL_VITE === '1' && !probe;
if (localVite && (ports.GATEWAY !== 3000 || ports.BACKEND === 3001)) {
  throw new Error('Local Vite acceptance requires gateway port 3000 and frontend port 3001.');
}
if (process.argv.slice(2).some((arg) => arg !== '--probe-failure')) {
  throw new Error('Only --probe-failure is supported; use E2E_*_PORT to change test ports.');
}
const npmCli = process.env.npm_execpath;
const require = createRequire(import.meta.url);
if (!npmCli || !fs.existsSync(npmCli)) throw new Error('Start this launcher with npm test.');
const env = {
  ...process.env,
  E2E_PROJECT: project,
  E2E_RUNTIME: runtime.replaceAll('\\', '/'),
  E2E_GATEWAY_PORT: String(ports.GATEWAY),
  E2E_BACKEND_PORT: String(ports.BACKEND),
  E2E_DB_PASSWORD: randomBytes(24).toString('hex'),
  E2E_MANAGED_RUN: '1',
  E2E_BASE_URL: `http://127.0.0.1:${ports.GATEWAY}`,
  E2E_GATEWAY_URL: `http://127.0.0.1:${ports.GATEWAY}`,
  E2E_MODE: 'gateway',
  E2E_PUBLIC_ORIGIN: `http://orbita.localhost:${ports.GATEWAY}`,
  // On the documented port, exercise the real Spring defaults plus one public origin.
  E2E_WS_ALLOWED_ORIGINS:
    ports.GATEWAY === 3000
      ? ''
      : `http://127.0.0.1:${ports.GATEWAY},http://localhost:${ports.GATEWAY},http://orbita.localhost:${ports.GATEWAY}`,
  // A real GIPHY key switches the live GIF journey on (never written anywhere); without one the
  // picker is on with a stub key and the specs answer GIPHY's requests themselves.
  E2E_GIPHY_API_KEY: process.env.GIPHY_API_KEY?.trim() || 'e2e-stub-key',
  E2E_GIPHY_LIVE: process.env.GIPHY_API_KEY?.trim() ? '1' : '0',
  E2E_ARTIFACTS: artifacts,
  E2E_FAILURE_PROBE: probe ? '1' : '0',
};
fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(artifacts, { recursive: true });
const emptyEnv = path.join(runtime, 'empty.env');
fs.writeFileSync(emptyEnv, '');
const composeArgs = [
  'compose',
  '--env-file',
  emptyEnv,
  '-f',
  path.join(e2e, 'compose.yml'),
  '-p',
  project,
];
let activeChild;
let composeAttempted = false;
let interrupted = false;
const stoppedChildren = new WeakSet();

function stopTree(child) {
  if (
    !child?.pid ||
    child.exitCode !== null ||
    child.signalCode !== null ||
    stoppedChildren.has(child)
  )
    return;
  stoppedChildren.add(child);
  if (process.platform === 'win32') {
    const result = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    result.on('error', () => {});
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      /* Already exited. */
    }
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    interrupted = true;
    stopTree(activeChild);
  });
}

function command(executable, args, label, cwd = e2e, extraEnv = {}) {
  console.log(`[E2E] ${label}`);
  const fd = fs.openSync(path.join(artifacts, `${label}.log`), 'a');
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      env: { ...env, ...extraEnv },
      stdio: ['ignore', fd, fd],
      detached: process.platform !== 'win32',
      windowsHide: true,
    });
    activeChild = child;
    child.once('error', reject);
    child.once('close', (code) => {
      fs.closeSync(fd);
      if (activeChild === child) activeChild = undefined;
      if (code === 0) resolve();
      else
        reject(new Error(`${label} exited ${code}; see ${path.join(artifacts, `${label}.log`)}`));
    });
  });
}

async function ensureFree(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', () =>
      reject(new Error(`Port ${port} is occupied; no existing server is reused.`))
    );
    server.listen(port, '127.0.0.1', () => server.close(resolve));
  });
}

async function waitFor(url, accept = 'application/json', timeout = 240_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (interrupted) throw new Error('Run interrupted');
    try {
      const response = await fetch(url, {
        headers: { Accept: accept },
        signal: AbortSignal.timeout(3000),
      });
      await response.arrayBuffer();
      if (response.status === 200) return;
    } catch {
      /* The owned service is still starting. */
    }
    await delay(500);
  }
  throw new Error(`Readiness timeout: ${url}`);
}

async function verifyVite() {
  await command('docker', [...composeArgs, 'stop', 'gateway'], 'built-gateway-stop');
  await ensureFree(3000);
  const controller = new AbortController();
  const services = [
    runNpm(['run', 'dev', '--workspace', 'gateway'], {
      label: 'Start source Gateway for local Vite acceptance',
      signal: controller.signal,
      env: {
        ...env,
        DOTENV_CONFIG_PATH: emptyEnv,
        PORT: '3000',
        SERVE_SPA: 'false',
        BACKEND_URL: `http://127.0.0.1:${ports.BACKEND}`,
        NODE_ENV: 'development',
      },
    }),
    runNpm(['run', 'dev', '--workspace', 'frontend'], {
      label: 'Start Vite for local acceptance',
      signal: controller.signal,
      env: { ...env, APP_PUBLIC_ORIGIN: '' },
    }),
  ];
  try {
    await Promise.race([
      waitFor('http://127.0.0.1:3001/api/forum/categories', 'application/json', 30000),
      Promise.race(services).then(() => {
        throw new Error('A source service exited during startup.');
      }),
    ]);
    await command(
      process.execPath,
      [require.resolve('@playwright/test/cli'), 'test'],
      'vite-tests',
      e2e,
      {
        E2E_MODE: 'vite',
        E2E_TEST_GREP: 'local origin:',
        E2E_ARTIFACTS: path.join(artifacts, 'vite'),
      }
    );
  } finally {
    controller.abort();
    await Promise.allSettled(services);
  }
}

let exitCode = 0;
try {
  const recovered = await cleanupAbandonedRuns();
  for (const name of recovered.recovered) console.log(`[E2E] Recovered abandoned run: ${name}`);
  for (const item of recovered.skipped)
    console.log(`[E2E] Left ${item.project} untouched: ${item.reason}`);
  for (const port of Object.values(ports)) await ensureFree(port);
  if (localVite) await ensureFree(3001);
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: repository,
    encoding: 'utf8',
  }).trim();
  fs.writeFileSync(
    path.join(artifacts, 'run.json'),
    JSON.stringify(
      {
        runId,
        project,
        owner: { pid: process.pid, hostname: os.hostname() },
        sha,
        node: process.version,
        ports,
        localVite,
        probe,
        baseURL: env.E2E_BASE_URL,
        gatewayURL: env.E2E_GATEWAY_URL,
        note: 'Working-tree source snapshot; credentials intentionally omitted.',
      },
      null,
      2
    )
  );
  for (const service of ['frontend', 'gateway', 'backend']) {
    const source = path.join(repository, service);
    fs.cpSync(source, path.join(runtime, service), {
      recursive: true,
      filter: (entry) => includeInSnapshot(path.relative(source, entry)),
    });
  }
  copyWorkspaceManifests(repository, runtime);
  composeAttempted = true;
  await command('docker', [...composeArgs, 'up', '--build', '--detach'], 'stack-start');
  await waitFor(`http://127.0.0.1:${ports.BACKEND}/api/forum/categories`);
  await waitFor(`${env.E2E_GATEWAY_URL}/health`);
  await waitFor(`${env.E2E_GATEWAY_URL}/api/forum/categories`);
  await waitFor(`${env.E2E_BASE_URL}/login`, 'text/html');
  await command(
    process.execPath,
    [require.resolve('@playwright/test/cli'), 'test'],
    'browser-tests'
  );
  if (localVite) await verifyVite();
} catch (error) {
  console.error(`[E2E] ${error.message}`);
  exitCode = interrupted ? 130 : 1;
} finally {
  let cleaned = !composeAttempted;
  if (composeAttempted) {
    try {
      await command('docker', [...composeArgs, 'logs', '--no-color'], 'stack-logs');
    } catch {
      /* Preserve the original error; teardown below is still required. */
    }
    try {
      await command(
        'docker',
        [...composeArgs, 'down', '--volumes', '--remove-orphans', '--rmi', 'local'],
        'stack-cleanup'
      );
      cleaned = true;
    } catch (error) {
      console.error(`[E2E] Cleanup failed: ${error.message}. Project: ${project}`);
      exitCode = 1;
    }
  }
  // Resolve/check the exact owned child before recursive Windows cleanup.
  assertOwnedRuntime(runtimeRoot, runtime);
  if (cleaned) {
    try {
      fs.rmSync(runtime, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch (error) {
      console.error(`[E2E] Runtime cleanup failed: ${error.message}`);
      exitCode = 1;
    }
  }
  fs.writeFileSync(path.join(artifacts, 'result.json'), JSON.stringify({ exitCode, interrupted }));
  console.log(`[E2E] Exit ${exitCode}. Evidence: ${artifacts}`);
}
process.exitCode = exitCode;
