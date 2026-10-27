import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { openDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

if (!existsSync('dist/index.html')) throw new Error('Build the frontend first: npm run build');
const db = openDatabase(':memory:');
const server = createApp(db).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
try {
  const page = await fetch(base);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /FRAME/);
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/)[1];
  assert.equal((await fetch(base + script)).status, 200);
  const health = await fetch(base + '/api/health');
  assert.equal((await health.json()).ok, true);
  const catalog = await fetch(base + '/api/catalog');
  assert.equal((await catalog.json()).movies.length, 100);
  assert.equal((await fetch(base + '/a-client-route')).status, 200);
  assert.equal((await fetch(base + '/api/missing-endpoint')).status, 404);
  assert.ok(page.headers.get('content-security-policy'));
  console.log(
    'Production smoke check passed: HTML, compiled JavaScript, API, catalog, SPA fallback and security headers.',
  );
} finally {
  await new Promise((resolve) => server.close(resolve));
  db.close();
}
