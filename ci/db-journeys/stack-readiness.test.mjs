import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { assertFreePorts, probeRest, probeBackend } from './stack-readiness.mjs';

async function withServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await fn(server.address().port); }
  finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}

test('a port already owned by another process and duplicate ports fail preflight', async () => {
  let port;
  await withServer((_req, res) => res.end(), async p => {
    port = p;
    await assert.rejects(assertFreePorts([p]), /unavailable for binding/);
    await assert.rejects(assertFreePorts([p, p]), /distinct valid/);
  });
  await assertFreePorts([port]);
});

test('REST probe requires authenticated table read and a real row array', async () => {
  await withServer((req, res) => {
    if (req.headers.authorization !== 'Bearer test-only' || req.headers.apikey !== 'test-only') { res.statusCode = 401; return res.end('{}'); }
    if (req.url.startsWith('/rest/v1/')) return res.end('[]');
    res.statusCode = 502; res.end('{"error":"upstream refused"}');
  }, async port => {
    await probeRest(port, '/rest/v1/users?select=id&limit=1', 'test-only');
    await assert.rejects(probeRest(port, '/users?select=id&limit=1', 'test-only'));
    await assert.rejects(probeRest(port, '/rest/v1/users?select=id&limit=1', 'wrong'));
    await assert.rejects(probeRest(port, '/rest/v1/users?select=id&limit=1', ''));
  });
  await withServer((_req,res) => res.end('{"status":"ok"}'), async port =>
    assert.rejects(probeRest(port, '/rest/v1/users?select=id&limit=1', 'test-only')));
});

test('backend liveness is not database readiness', async () => {
  await withServer((_req,res) => { res.statusCode = 503; res.end('{"status":"not ready"}'); }, async port => assert.rejects(probeBackend(port)));
  await withServer((_req,res) => res.end('{"status":"ok"}'), async port => assert.rejects(probeBackend(port)));
  await withServer((req,res) => { assert.equal(req.url, '/api/health/ready'); res.end('{"status":"ready"}'); }, probeBackend);
});
