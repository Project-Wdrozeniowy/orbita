import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { repository } from '../process.mjs';

for (const [args, message] of [
  [['reset'], 'reset --confirm-reset'],
  [['--confirm-reset'], 'only applies to reset'],
  [['stop', '--anchor', '2026-12-29'], 'only applies to start or reset'],
  [['--anchor', '2026-02-30'], 'valid UTC date'],
  [['--anchor', '2999-01-01'], 'valid UTC date'],
  [['start', 'orbita'], 'Usage:'],
]) {
  test(`demo rejects ${args.join(' ')} before accessing Docker`, () => {
    const result = spawnSync(process.execPath, ['tools/demo-data/demo.mjs', ...args], {
      cwd: repository,
      encoding: 'utf8',
      timeout: 5000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(message), result.stderr);
    assert.equal(result.stdout, '');
  });
}
