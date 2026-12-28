import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';

const root = new URL('../../', import.meta.url);
const require = createRequire(import.meta.url);
const wrangler = path.join(
  path.dirname(require.resolve('wrangler/package.json')),
  'bin/wrangler.js',
);

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  return port;
}

let child;
let origin;
let log = '';

before(async () => {
  const port = await freePort();
  origin = `http://127.0.0.1:${port}`;
  child = spawn(
    process.execPath,
    [wrangler, 'dev', '--ip', '127.0.0.1', '--port', String(port)],
    { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  );
  child.stdout.on('data', (chunk) => {
    log += chunk;
  });
  child.stderr.on('data', (chunk) => {
    log += chunk;
  });
  const deadline = Date.now() + 60_000;
  while (!log.includes('Ready on')) {
    assert.ok(child.exitCode === null && Date.now() < deadline, log);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
});

after(async () => {
  if (child?.exitCode === null) {
    child.kill('SIGTERM');
    await once(child, 'exit');
  }
});

test('serves PNG files with a long-lived cache', async () => {
  const response = await fetch(`${origin}/v1/2027/50.png`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(
    response.headers.get('cache-control'),
    'public, max-age=31536000, immutable',
  );
  const body = Buffer.from(await response.arrayBuffer());
  assert.ok(body.equals(await readFile(new URL('dist/v1/2027/50.png', root))));
});

test('missing paths are a 404 and never HTML', async () => {
  for (const url of [
    '/v1/2027/101.png',
    '/v1/2027/50',
    '/v1/2025/50.png',
    '/v1/2036/50.png',
    '/v2/2027/50.png',
    '/_headers',
    '/',
  ]) {
    const response = await fetch(`${origin}${url}`);
    assert.equal(response.status, 404, url);
    assert.doesNotMatch(
      response.headers.get('content-type') ?? '',
      /html/,
      url,
    );
    await response.arrayBuffer();
  }
});

// A year added by a later deploy must not be cached as missing.
test('404 for a year that is not built yet is not cached', async () => {
  for (const url of ['/v1/2025/50.png', '/v1/2036/50.png', '/v2/2027/50.png']) {
    const response = await fetch(`${origin}${url}`);
    assert.doesNotMatch(
      response.headers.get('cache-control') ?? '',
      /immutable|max-age=31536000/,
      url,
    );
    await response.arrayBuffer();
  }
});
