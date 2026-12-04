import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = fileURLToPath(new URL('../', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const run = args => spawnSync(process.execPath, ['server.js', ...args], { cwd: root, encoding: 'utf8', timeout: 5000 });

test('help and version work without starting an MCP connection', () => {
  const help = run(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /https:\/\/jobicy\.com\/mcp/);
  assert.match(help.stdout, /waits for MCP input/);
  assert.equal(help.stderr, '');
  const version = run(['--version']);
  assert.equal(version.status, 0);
  assert.equal(version.stdout.trim(), pkg.version);
  assert.equal(version.stderr, '');
});

test('unknown CLI arguments fail without contaminating MCP stdout', () => {
  const result = run(['--url', 'https://example.com/mcp']);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Unknown arguments/);
});
