import { createServer } from 'node:net';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { lifecycle, run } from '../workspace/process.mjs';

const project = 'orbita-demo';
const database = 'orbita_demo';
const base = 'http://127.0.0.1:3200';
const ownershipLabel = 'org.orbita.local-demo';
const datasetVersion = 2;
const usage = 'Usage: npm run demo -- [start|stop|reset] [--anchor YYYY-MM-DD] [--confirm-reset]';

function options() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { anchor: { type: 'string' }, 'confirm-reset': { type: 'boolean' } },
  });
  const [action = 'start'] = positionals;
  const anchor = values.anchor;
  if (positionals.length > 1 || !['start', 'stop', 'reset'].includes(action))
    throw new Error(usage);
  if (action === 'reset' && !values['confirm-reset']) {
    throw new Error(
      'Reset replaces all demo forum data and signs everyone out. Run npm run demo -- reset --confirm-reset to proceed.'
    );
  }
  if (action !== 'reset' && values['confirm-reset'])
    throw new Error('--confirm-reset only applies to reset.');
  if (anchor !== undefined) {
    if (action === 'stop') throw new Error('--anchor only applies to start or reset.');
    const date = new Date(`${anchor}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(anchor) ||
      !Number.isFinite(date.valueOf()) ||
      date.toISOString().slice(0, 10) !== anchor ||
      date > new Date() ||
      anchor < '0001-03-17'
    ) {
      throw new Error('--anchor must be a valid UTC date on or before today.');
    }
  }
  return { action, anchor };
}

async function lockOperation() {
  // The host releases this loopback lock even if the launcher is interrupted.
  const lock = createServer((socket) => socket.destroy());
  await new Promise((resolve, reject) => {
    lock.once('error', () =>
      reject(
        new Error(
          'Cannot take the demo operation lock on 127.0.0.1:3201. Wait for the other command or free that port.'
        )
      )
    );
    lock.listen(3201, '127.0.0.1', resolve);
  });
  return lock;
}

async function ready(signal) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const request = {
        signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
        redirect: 'error',
      };
      const health = await fetch(`${base}/health`, request);
      await health.arrayBuffer();
      const forum = await fetch(`${base}/api/forum/categories`, request);
      if (health.ok && forum.ok && Array.isArray(await forum.json())) return;
      if (!forum.bodyUsed) await forum.arrayBuffer();
    } catch {
      // Express or Spring is still starting.
    }
    await delay(500, undefined, { signal });
  }
  throw new Error('Demo readiness failed. Inspect the demo Compose logs.');
}

await lifecycle(async (signal) => {
  const { action, anchor } = options();
  const lock = await lockOperation();
  try {
    const docker = (args, label, capture = true) => run('docker', args, { label, capture, signal });
    const compose = (args, label, capture = false) =>
      docker(
        [
          'compose',
          '--env-file',
          '.env',
          '-p',
          project,
          '-f',
          'docker-compose.yml',
          '-f',
          'tools/demo-data/compose.yml',
          ...args,
        ],
        label,
        capture
      );
    const dockerContextHost = await docker(
      ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'],
      'Read Docker context'
    );
    const hosts = [dockerContextHost, process.env.DOCKER_HOST].filter(Boolean);
    if (!hosts.length || hosts.some((host) => !/^(npipe|unix):\/\//.test(host))) {
      throw new Error(
        'The demo requires a local Docker Engine (Unix socket or Windows named pipe).'
      );
    }
    for (const args of [
      ['ps', '-aq', '--filter', `label=com.docker.compose.project=${project}`],
      ['volume', 'ls', '-q', '--filter', `name=^${project}_(postgres|redis)_data$`],
      ['network', 'ls', '-q', '--filter', `name=^${project}_devpulse-net$`],
    ]) {
      const label = `Check demo ${args[0]} ownership`;
      const all = await docker(args, label);
      if (!all) continue;
      const owned = await docker([...args, '--filter', `label=${ownershipLabel}=true`], label);
      const ownedIds = new Set(owned.split(/\s+/));
      if (all.split(/\s+/).some((id) => !ownedIds.has(id))) {
        throw new Error(
          `The reserved Compose project ${project} contains resources without the demo ownership label.`
        );
      }
    }
    if (action === 'stop') {
      await compose(['stop'], 'Stop demo services and keep their volumes');
      return;
    }

    await compose(
      ['up', '-d', '--wait', '--wait-timeout', '90', 'postgres', 'redis'],
      'Start isolated demo storage'
    );
    const sql = (args, label) =>
      compose(
        [
          'exec',
          '-T',
          'postgres',
          'sh',
          '-ec',
          'exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"',
          'psql',
          ...args,
        ],
        label,
        true
      );
    const status = await sql(
      [
        '-c',
        "SELECT 'owned:' || (to_regclass('public.flyway_schema_history') IS NOT NULL)::text FROM orbita_demo_control.dataset WHERE current_database() = 'orbita_demo' AND singleton",
      ],
      'Verify demo database ownership'
    );
    const owned = status.match(/^owned:(true|false)$/m);
    if (!owned) throw new Error('The PostgreSQL database has no valid demo ownership marker.');
    const load = (mode, chosenAnchor = '') =>
      sql(
        [
          '-v',
          `confirm=${database}`,
          '-v',
          `mode=${mode}`,
          '-v',
          `anchor=${chosenAnchor}`,
          '-f',
          '/orbita-demo/load-demo-data.sql',
        ],
        `Demo dataset ${mode}`
      );
    const readMarker = (output) => {
      const marker = output.match(/^dataset:(\d*)\|(\d{4}-\d{2}-\d{2})?$/m);
      if (!marker) throw new Error('The demo loader did not return a valid dataset marker.');
      return { version: Number(marker[1]), anchor: marker[2] };
    };
    let existing;
    if (owned[1] === 'true') existing = readMarker(await load('inspect'));
    if (
      action === 'start' &&
      existing?.version &&
      (existing.version !== datasetVersion || (anchor && existing.anchor !== anchor))
    ) {
      throw new Error(
        `Existing demo is version ${existing.version}, anchor ${existing.anchor}. Use an explicit reset to replace it.`
      );
    }

    if (action === 'reset')
      console.log('Replacing demo forum data and invalidating all demo sessions.');
    const loading = !existing?.version || action === 'reset';
    if (loading) {
      await compose(['stop', 'gateway'], 'Keep the demo unpublished while preparing data');
      await compose(
        ['up', '-d', '--build', '--wait', '--wait-timeout', '240', 'backend'],
        'Apply and validate demo migrations'
      );
      await compose(['stop', 'backend'], 'Pause backend writes during demo loading');
      const chosenAnchor = anchor ?? existing?.anchor ?? new Date().toISOString().slice(0, 10);
      existing = readMarker(await load(action === 'reset' ? 'replace' : 'seed', chosenAnchor));
    }
    await compose(
      [
        'up',
        '-d',
        loading ? '--no-build' : '--build',
        '--wait',
        '--wait-timeout',
        '240',
        'backend',
      ],
      'Start demo backend'
    );
    await compose(
      ['up', '-d', '--build', '--no-deps', 'gateway'],
      'Start the loopback demo gateway'
    );
    await ready(signal);
    console.log(
      `Orbita demo ready at ${base} (dataset version ${existing.version}, UTC anchor ${existing.anchor}).`
    );
    console.log(
      `Verify baseline figures: node tools/demo-data/check.mjs --anchor ${existing.anchor}`
    );
  } finally {
    lock.close();
  }
});
