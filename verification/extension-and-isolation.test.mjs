import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { WebSocketServer } from 'ws';
import { bridgeExtension } from '../extension.mjs';
import { generateLocalTlsMaterial } from '../configuration.mjs';
import { adminSocketPath } from '../sessions.mjs';

const exec = promisify(execFile);
const stop = (server) => new Promise((resolve) => server.close(resolve));
const listen = (server, port = 0) =>
  new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));

async function createTlsFixture(dir, hostname = '127.0.0.1') {
  const caKey = join(dir, 'ca.key');
  const caCert = join(dir, 'ca.crt');
  await exec('openssl', [
    'req',
    '-x509',
    '-newkey',
    'ec',
    '-pkeyopt',
    'ec_paramgen_curve:prime256v1',
    '-nodes',
    '-keyout',
    caKey,
    '-out',
    caCert,
    '-days',
    '1',
    '-subj',
    '/CN=HH Bridge Test CA',
  ]);

  async function issueLeaf(name) {
    const key = join(dir, `${name}.key`);
    const csr = join(dir, `${name}.csr`);
    const cert = join(dir, `${name}.crt`);
    const ext = join(dir, `${name}.ext`);
    await writeFile(
      ext,
      `subjectAltName=IP:${hostname},DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n`,
    );
    await exec('openssl', [
      'req',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      key,
      '-out',
      csr,
      '-subj',
      `/CN=${name}.local`,
    ]);
    await exec('openssl', [
      'x509',
      '-req',
      '-in',
      csr,
      '-CA',
      caCert,
      '-CAkey',
      caKey,
      '-CAcreateserial',
      '-out',
      cert,
      '-days',
      '1',
      '-extfile',
      ext,
    ]);
    return {
      certPath: cert,
      keyPath: key,
      certPem: await readFile(cert, 'utf8'),
      keyPem: await readFile(key, 'utf8'),
    };
  }

  return {
    caPem: await readFile(caCert, 'utf8'),
    leaf1: await issueLeaf('leaf1'),
    leaf2: await issueLeaf('leaf2'),
  };
}

function httpsGet(url, { ca, headers = {} }) {
  return new Promise((resolve, reject) => {
    const req = httpsRequest(
      url,
      { method: 'GET', ca, rejectUnauthorized: true, headers, agent: false },
      (res) => {
        let body = '';
        const peerCert = res.socket.getPeerCertificate();
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () =>
          resolve({ status: res.statusCode, body, fingerprint256: peerCert.fingerprint256 }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });
}

test(
  'Extension plugin supports listener config, port conflict feedback, HTTPS cert replacement, and restart persistence',
  { timeout: 30_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'hh-ext-test-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'assets', 'index.html'), '<head></head><div id="root"></div>');
    const fixtureToken = 'isolated-runtime-extension-token';
    const runtime = createServer((req, res) => {
      if (req.headers.authorization !== 'Bearer ' + fixtureToken) {
        res.writeHead(401).end('{}');
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          account: { tenantId: 't-local', accountId: 'a-local' },
          agent: { agentId: 'default' },
        }),
      );
    });
    const wss = new WebSocketServer({ server: runtime, path: '/v1/sync' });
    await listen(runtime);
    const connectionFile = join(dir, 'connection.json');
    await writeFile(
      connectionFile,
      JSON.stringify({
        url: 'http://127.0.0.1:' + runtime.address().port,
        token: fixtureToken,
        agentId: 'default',
        scope: { tenantId: 't-local', accountId: 'a-local', agentId: 'default' },
      }),
    );
    const bridgeConfig = join(dir, 'bridge.json');
    await writeFile(
      bridgeConfig,
      JSON.stringify({
        connectionFile,
        dataDirectory: join(dir, 'state'),
        assets: join(dir, 'assets'),
        port: 0,
      }),
    );

    const prevConfig = process.env.HH_DEV_WEB_ACCESS_CONFIG;
    process.env.HH_DEV_WEB_ACCESS_CONFIG = bridgeConfig;

    const routes = new Map();
    const storage = new Map();
    const api = {
      request: { scope: { tenantId: 't-local', accountId: 'a-local', agentId: 'default' } },
      http: {
        register({ method, path, handle }) {
          routes.set(`${method} ${path}`, handle);
        },
      },
      storage: {
        async get(id) {
          return storage.get(id) ?? null;
        },
        async put({ id, expectedRevision, value }) {
          const existing = storage.get(id);
          if ((existing?.revision ?? null) !== expectedRevision)
            throw new Error('revision_conflict');
          const next = { revision: (existing?.revision ?? 0) + 1, value };
          storage.set(id, next);
          return next;
        },
      },
    };
    const instance = await bridgeExtension.create(api);
    t.after(async () => {
      await instance.stop();
      if (prevConfig === undefined) delete process.env.HH_DEV_WEB_ACCESS_CONFIG;
      else process.env.HH_DEV_WEB_ACCESS_CONFIG = prevConfig;
      wss.close();
      await stop(runtime);
      await rm(dir, { recursive: true, force: true });
    });

    const call = async (method, path, body) => {
      const handler = routes.get(`${method} ${path}`);
      assert.ok(handler, `Missing route ${method} ${path}`);
      const res = await handler({ body, query: {} });
      return res.body;
    };

    // Initial stopped status includes deviceId and empty devices.
    const initial = await call('GET', '/status');
    assert.equal(initial.ok, true);
    assert.equal(initial.status.running, false);
    assert.ok(initial.status.deviceId);

    // Reject non-loopback HTTP host and invalid port.
    const badHost = await call('POST', '/configure', { mode: 'http', host: '0.0.0.0', port: 0 });
    assert.equal(badHost.ok, false);
    assert.equal(badHost.code, 'http_loopback_only');
    const badPort = await call('POST', '/configure', {
      mode: 'http',
      host: '127.0.0.1',
      port: 70000,
    });
    assert.equal(badPort.ok, false);
    assert.equal(badPort.code, 'invalid_port');

    // Port conflict detection on a busy fixed port.
    const blocker = createServer((_req, res) => res.end());
    await listen(blocker, 0);
    const busyPort = blocker.address().port;
    try {
      const configuredBusy = await call('POST', '/configure', {
        mode: 'http',
        host: '127.0.0.1',
        port: busyPort,
      });
      assert.equal(configuredBusy.ok, true);
      const conflict = await call('POST', '/start', {});
      assert.equal(conflict.ok, false);
      assert.equal(conflict.code, 'port_in_use');
    } finally {
      await stop(blocker);
    }

    // Weak access key is rejected; random key works while stopped.
    const weak = await call('POST', '/access-key', { key: 'short-weak-key' });
    assert.equal(weak.ok, false);
    assert.equal(weak.code, 'weak_key');
    const createdKey = await call('POST', '/access-key', {});
    assert.equal(createdKey.ok, true);
    assert.ok(createdKey.key.length >= 24);
    assert.equal(createdKey.status.configured, true);

    // Configure HTTPS with imported PEM certificate and verify live certificate replacement.
    const tls = await createTlsFixture(dir, '127.0.0.1');
    const httpsConfigured = await call('POST', '/configure', {
      mode: 'https',
      host: '127.0.0.1',
      port: 0,
      origin: 'https://127.0.0.1',
      tlsSource: 'imported',
      certPem: tls.leaf1.certPem,
      keyPem: tls.leaf1.keyPem,
    });
    assert.equal(httpsConfigured.ok, true);
    assert.ok(httpsConfigured.status.certInfo?.fingerprint256);
    assert.ok(!JSON.stringify(httpsConfigured).includes('PRIVATE KEY'));

    const started = await call('POST', '/start', {});
    assert.equal(started.ok, true);
    assert.match(started.status.url, /^https:\/\/127\.0\.0\.1:\d+$/);

    const firstTls = await httpsGet(started.status.url + '/', { ca: tls.caPem });
    assert.equal(firstTls.status, 200);
    assert.equal(firstTls.fingerprint256, started.status.certInfo.fingerprint256);

    // Wrong Host header (even one present in cert SAN) is rejected with 403 on HTTPS.
    const wrongHost = await httpsGet(started.status.url + '/', {
      ca: tls.caPem,
      headers: { host: 'localhost:' + new URL(started.status.url).port },
    });
    assert.equal(wrongHost.status, 403);

    // Live TLS certificate replacement via /tls.
    const replaced = await call('POST', '/tls', {
      tlsSource: 'imported',
      certPem: tls.leaf2.certPem,
      keyPem: tls.leaf2.keyPem,
    });
    assert.equal(replaced.ok, true);
    assert.notEqual(replaced.status.certInfo.fingerprint256, firstTls.fingerprint256);

    const secondTls = await httpsGet(started.status.url + '/', { ca: tls.caPem });
    assert.equal(secondTls.status, 200);
    assert.equal(secondTls.fingerprint256, replaced.status.certInfo.fingerprint256);

    // Invite generation returns QR data URL and expiresAt.
    const invite = await call('POST', '/invite', {});
    assert.equal(invite.ok, true);
    assert.match(invite.qr, /^data:image\/png;base64,/);
    assert.ok(invite.url.startsWith(started.status.url + '/#invite='));

    // Stop service and verify stopped status still retains deviceId and configured flag.
    const stopped = await call('POST', '/stop', {});
    assert.equal(stopped.ok, true);
    assert.equal(stopped.status.running, false);
    assert.equal(stopped.status.configured, true);
    await assert.rejects(() => httpsGet(started.status.url + '/', { ca: tls.caPem }));

    // Auto-generate local CA + leaf cert, start HTTPS, verify trusted by generated CA,
    // then regenerate live and verify new leaf fingerprint is still trusted by the SAME CA!
    const autoGen1 = await call('POST', '/tls-generate', { origin: 'https://127.0.0.1' });
    assert.equal(autoGen1.ok, true);
    assert.ok(autoGen1.status.caInfo?.fingerprint256);
    assert.ok(autoGen1.status.certInfo?.fingerprint256);
    const caResp = await call('GET', '/ca-cert');
    assert.equal(caResp.ok, true);
    assert.match(caResp.pem, /-----BEGIN CERTIFICATE-----/);
    assert.ok(!caResp.pem.includes('PRIVATE KEY'));

    const autoStarted = await call('POST', '/start', {});
    assert.equal(autoStarted.ok, true);
    const autoTls1 = await httpsGet(autoStarted.status.url + '/', { ca: caResp.pem });
    assert.equal(autoTls1.status, 200);
    assert.equal(autoTls1.fingerprint256, autoGen1.status.certInfo.fingerprint256);

    const autoGen2 = await call('POST', '/tls-generate', {});
    assert.equal(autoGen2.ok, true);
    assert.equal(autoGen2.status.caInfo.fingerprint256, autoGen1.status.caInfo.fingerprint256);
    assert.notEqual(autoGen2.status.certInfo.fingerprint256, autoTls1.fingerprint256);

    const autoTls2 = await httpsGet(autoStarted.status.url + '/', { ca: caResp.pem });
    assert.equal(autoTls2.status, 200);
    assert.equal(autoTls2.fingerprint256, autoGen2.status.certInfo.fingerprint256);

    // Verify 3 failed login attempts blacklist IP (429 ip_blocked) and POST /unblock clears it.
    const postLogin = (credential) =>
      new Promise((resolve, reject) => {
        const body = JSON.stringify({ method: 'key', credential, name: 'Intruder' });
        const req = httpsRequest(
          autoStarted.status.url + '/bridge/login',
          {
            method: 'POST',
            ca: caResp.pem,
            headers: {
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(body),
              origin: autoStarted.status.url,
            },
          },
          (res) => {
            let text = '';
            res.on('data', (c) => (text += c));
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
          },
        );
        req.on('error', reject);
        req.end(body);
      });
    assert.equal((await postLogin('wrong-attempt-1')).status, 401);
    assert.equal((await postLogin('wrong-attempt-2')).status, 401);
    const third = await postLogin('wrong-attempt-3');
    assert.equal(third.status, 429);
    assert.equal(third.body.error, 'ip_blocked');
    // 4th attempt is immediately rejected before verification even with valid key.
    const fourth = await postLogin(createdKey.key);
    assert.equal(fourth.status, 429);
    assert.equal(fourth.body.error, 'ip_blocked');

    const blockedStatus = await call('GET', '/status');
    assert.equal(blockedStatus.status.blocked.length, 1);
    assert.equal(blockedStatus.status.blocked[0].durationHours, 1);

    const unblocked = await call('POST', '/unblock', {
      ip: blockedStatus.status.blocked[0].ip,
    });
    assert.equal(unblocked.ok, true);
    assert.equal(unblocked.unblocked, true);
    assert.equal(unblocked.status.blocked.length, 0);
    assert.equal((await postLogin(createdKey.key)).status, 200);

    await call('POST', '/stop', {});
  },
);

test(
  'Cross-platform admin socket path and pure-Node X.509 generation (IPv6 & DNS)',
  { timeout: 15_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'hh-x509-test-'));
    t.after(() => rm(dir, { recursive: true, force: true }));

    // Verify Windows named pipe path & pure-Node X.509 generation (IPv4, IPv6, DNS).
    assert.match(
      adminSocketPath('C:\\Users\\demo\\bridge', 'win32'),
      /^\\\\\.\\pipe\\hh-web-access-[a-f0-9]{24}$/,
    );
    assert.equal(adminSocketPath('/tmp/demo', 'darwin'), '/tmp/demo/admin.sock');

    const tlsDir = join(dir, 'tls-x509');
    const ipv6Gen = await generateLocalTlsMaterial(tlsDir, 'https://[::1]');
    assert.ok(ipv6Gen.info.san.includes('IP Address:0:0:0:0:0:0:0:1'));
    const dnsGen = await generateLocalTlsMaterial(tlsDir, 'https://win-host.local');
    assert.ok(dnsGen.info.san.includes('DNS:win-host.local'));
    assert.equal(dnsGen.caInfo.fingerprint256, ipv6Gen.caInfo.fingerprint256);
    if (process.platform !== 'win32') {
      const verified = await exec('openssl', [
        'verify',
        '-CAfile',
        join(tlsDir, 'ca.crt'),
        join(tlsDir, 'cert.pem'),
      ]);
      assert.match(verified.stdout, /OK/);
    }
  },
);
