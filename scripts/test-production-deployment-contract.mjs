import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import { test } from 'node:test';

const commit = '0123456789abcdef0123456789abcdef01234567';
const other = 'fedcba9876543210fedcba9876543210fedcba98';
const shell = '<div id="root"></div><script src="/assets/app.js"></script>';
function respond(res, status, payload) {
  res.writeHead(status, { 'content-type': typeof payload === 'string' ? 'text/html' : 'application/json' });
  res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
}
async function serve(handler, servers) {
  const server = http.createServer(handler);
  servers.push(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}
async function verify(options = {}) {
  const servers = [];
  const apiHandler = (req, res) => {
    const path = req.url.split('?')[0];
    if (path.endsWith('/health/ready')) return respond(res, 200, { status: options.readiness || 'ready' });
    if (path.endsWith('/health')) return respond(res, 200, { status: options.health || 'ok', buildId: options.backendCommit || commit });
    if (path === '/api/cars') return respond(res, 200, { success: true, data: [] });
    if (path === '/api/v1/auth/csrf') return respond(res, 200, { success: true, csrfToken: 'x'.repeat(32) });
    respond(res, 404, {});
  };
  try {
    const api = await serve(apiHandler, servers);
    const publicUrl = await serve((req, res) => {
      if (req.url.startsWith('/release.json')) return respond(res, 200, { commit: options.publicCommit || commit, releaseId: 'fixture' });
      if (req.url === '/') return respond(res, 200, shell);
      apiHandler(req, res);
    }, servers);
    const raw = await serve((req, res) => {
      const bypassed = req.headers['x-vercel-protection-bypass'] === 'fixture-bypass-secret';
      // Deployment Protection: 401 for every path unless trusted automation presents the bypass secret on a page request.
      // An API path that receives the secret would be a leak of the isolation contract, so it is answered 200 to make that visible.
      if (req.headers['x-vercel-protection-bypass'] && req.url.startsWith('/api/')) return respond(res, 200, {});
      if (options.protectedRaw && !bypassed) return respond(res, 401, {});
      if (req.url.startsWith('/release.json')) return respond(res, 200, { commit, releaseId: 'fixture' });
      if (req.url === '/') return respond(res, 200, shell);
      respond(res, options.rawLeak ? 200 : 404, {});
    }, servers);
    const apex = await serve((req, res) => {
      res.writeHead(308, { location: publicUrl + (options.brokenRedirect ? '/' : req.url) });
      res.end();
    }, servers);
    const child = spawn(process.execPath, ['scripts/verify-production-deployment.mjs'], {
      env: { ...process.env, DEPLOYMENT_URL: raw, PUBLIC_URL: publicUrl, API_URL: api, APEX_URL: apex,
        EXPECTED_COMMIT: commit, VERIFY_ONLY: '', RELEASE_PROPAGATION_ATTEMPTS: '1',
        RELEASE_PROPAGATION_DELAY_MS: '0', SMOKE_TIMEOUT_MS: '3000',
        VERCEL_AUTOMATION_BYPASS_SECRET: options.bypass ? 'fixture-bypass-secret' : '' },
    });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    const [code] = await once(child, 'close');
    return { code, output };
  } finally {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  }
}
test('canonical host is public, apex redirects and generated host is isolated', async () => {
  const result = await verify();
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /Production verification PASSED/);
});
test('protected generated host is verified with the automation bypass and stays isolated for API paths', async () => {
  const result = await verify({ protectedRaw: true, bypass: true });
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /PASS Release identity/);
  assert.match(result.output, /PASS Deployment isolation \/api\/health: HTTP 401/);
});
for (const [name, options, expected] of [
  ['protected generated host without the bypass secret', { protectedRaw: true }, /FAIL Release identity: HTTP 401/],
  ['generated host leak', { rawLeak: true }, /FAIL Deployment isolation/],
  ['redirect loses path or query', { brokenRedirect: true }, /FAIL Apex redirect/],
  ['backend is not ready', { readiness: 'not_ready' }, /FAIL Direct API readiness/],
  ['backend is degraded', { health: 'degraded' }, /FAIL API health: service reports degraded/],
  ['wrong frontend release', { publicCommit: other }, /FAIL Release parity/],
  ['wrong deployed backend', { backendCommit: other }, /FAIL API runtime identity/],
]) {
  test('rejects ' + name, async () => {
    const result = await verify(options);
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, expected);
  });
}
