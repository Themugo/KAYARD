// CI-only, loopback stack checks. Never probe an external service.
import net from 'node:net';
import { pathToFileURL } from 'node:url';

export async function assertFreePorts(ports) {
  const values = ports.map(Number);
  if (values.length !== new Set(values).size || values.some(p => !Number.isInteger(p) || p < 1 || p > 65535)) {
    throw new Error('Journey ports must be distinct valid TCP ports');
  }
  const servers = [];
  try {
    for (const port of values) {
      const server = net.createServer();
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen({ host: '127.0.0.1', port, exclusive: true }, resolve);
      }).catch(() => { throw new Error(`Journey port ${port} is unavailable for binding`); });
      servers.push(server);
    }
  } finally {
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  }
}

export async function probeRest(port, path, token) {
  if (!token) throw new Error('Missing disposable service token');
  if (!['/users?select=id&limit=1', '/rest/v1/users?select=id&limit=1'].includes(path)) throw new Error('Invalid readiness path');
  const res = await fetch(`http://127.0.0.1:${Number(port)}${path}`, {
    headers: { Authorization: `Bearer ${token}`, apikey: token },
    signal: AbortSignal.timeout(3000), redirect: 'error',
  });
  if (res.status !== 200 || !Array.isArray(await res.json())) throw new Error('PostgREST readiness query did not return a successful row array');
}

export async function probeBackend(port) {
  const res = await fetch(`http://127.0.0.1:${Number(port)}/api/health/ready`, {
    signal: AbortSignal.timeout(3000), redirect: 'error',
  });
  if (res.status !== 200 || (await res.json())?.status !== 'ready') throw new Error('Backend database readiness check failed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...args] = process.argv.slice(2);
  try {
    if (mode === 'ports') await assertFreePorts(args);
    else if (mode === 'rest') await probeRest(args[0], args[1], process.env.KAYARD_CI_PROBE_TOKEN);
    else if (mode === 'backend') await probeBackend(args[0]);
    else throw new Error('Unknown readiness check');
  } catch (error) {
    // Do not print response bodies, URLs with credentials, or authorization headers.
    console.error(error.message);
    process.exitCode = 1;
  }
}
