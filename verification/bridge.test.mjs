import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import WebSocket, { WebSocketServer } from 'ws';
import { decrypt, encrypt, encoding, newIdentity, publicKey, purposes } from '../crypto.mjs';
import { startBridge } from '../server.mjs';
import { productPath } from '../routes.mjs';
import { sessionStore, validAccessKey } from '../sessions.mjs';

const stop = (server) => new Promise((resolve) => server.close(resolve));
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const fixtureToken = 'isolated-runtime-fixture';
const apiPath = '/hh-api/v1/chat/conversations/sample/messages';
const imagePath = '/hh-attachments/image';

test(
  'Bridge authenticates four login combinations and protects the product and sync routes',
  { timeout: 15_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'hh-bridge-test-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'assets', 'index.html'), '<head></head><div id="root"></div>');
    const workspace = join(dir, 'workspace');
    const file = join(workspace, 'photo.png');
    const outside = join(dir, 'outside.png');
    const data = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aONsAAAAASUVORK5CYII=',
      'base64',
    );
    await mkdir(workspace);
    await writeFile(file, data);
    await writeFile(outside, data);
    let sends = 0;
    const runtime = createServer((req, res) => {
      if (req.headers.authorization !== 'Bearer ' + fixtureToken) {
        res.writeHead(401).end('{}');
        return;
      }
      req.resume();
      req.on('end', () => {
        if (req.method === 'POST' && req.url.endsWith('/messages')) sends++;
        res.writeHead(200, { 'content-type': 'application/json' });
        const result =
          req.url === '/v1/me/workspace'
            ? { workspace }
            : req.url === '/v1/chat/conversations/sample/file-roots'
              ? { roots: [workspace] }
              : { expected: true };
        res.end(JSON.stringify(result));
      });
    });
    const upstreamSockets = new WebSocketServer({ server: runtime, path: '/v1/sync' });
    upstreamSockets.on('connection', (socket) => {
      socket.once('message', (input) => {
        const frame = JSON.parse(input.toString());
        if (frame.token === fixtureToken && frame.mode === 'invalidate')
          socket.send(JSON.stringify({ type: 'invalidate', cursor: 'fixture-update' }));
        else socket.close();
      });
    });
    await listen(runtime);
    const service = await startBridge({
      connection: { url: 'http://127.0.0.1:' + runtime.address().port, token: fixtureToken },
      directory: join(dir, 'state'),
      assets: join(dir, 'assets'),
      client: '// fixture bundle',
    });
    t.after(async () => {
      await service.close();
      for (const socket of upstreamSockets.clients) socket.terminate();
      upstreamSockets.close();
      await stop(runtime);
      await rm(dir, { recursive: true, force: true });
    });

    function admin(command) {
      const socket = createConnection(service.adminPath);
      let data = '';
      socket.setEncoding('utf8');
      socket.on('connect', () => socket.write(JSON.stringify(command) + '\n'));
      socket.on('data', (chunk) => {
        data += chunk;
      });
      return once(socket, 'end').then(() => JSON.parse(data));
    }

    async function issueInvite() {
      const { url } = await admin({ action: 'invite' });
      return new URLSearchParams(new URL(url).hash.slice(1)).get('invite');
    }

    function request(path, options = {}, cookie) {
      return fetch(service.origin + path, {
        ...options,
        headers: { ...(cookie ? { cookie } : {}), ...options.headers },
      });
    }
    function post(path, value, cookie, origin = service.origin) {
      return request(
        path,
        {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify(value),
        },
        cookie,
      );
    }

    const client = await newIdentity();
    const serverKey = await publicKey(await (await request('/bridge/transport-key')).json());
    async function seal(operation, id = randomUUID()) {
      return encrypt(serverKey, purposes.request, {
        operation,
        id,
        at: Date.now(),
        replyKey: client.publicJwk,
      });
    }
    function sendSealed(body, cookie) {
      return request(
        '/bridge/sealed',
        {
          method: 'POST',
          headers: { origin: service.origin, 'content-type': encoding },
          body,
        },
        cookie,
      );
    }
    async function sealed(operation, cookie) {
      const result = await sendSealed(await seal(operation), cookie);
      return {
        cookie: result.headers.get('set-cookie')?.split(';')[0],
        data: await decrypt(client.privateKey, purposes.response, await result.text()),
      };
    }

    assert.match(await (await request('/')).text(), /id="transport"/);
    assert.equal((await request('/hh-api/v1/agents')).status, 401);
    assert.equal((await post('/bridge/login', {}, undefined, 'http://invalid.local')).status, 403);
    const invalidHost = await new Promise((resolve, reject) => {
      get(service.origin, { headers: { host: 'invalid.local' } }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject);
    });
    assert.equal(invalidHost, 403);
    const { key } = await admin({ action: 'key' });
    const standard = await post('/bridge/login', { method: 'key', credential: key });
    const standardCookie = standard.headers.get('set-cookie').split(';')[0];
    assert.equal(standard.status, 200);
    assert.equal((await request('/app', {}, standardCookie)).status, 200);
    assert.equal(
      (await post(apiPath, { text: 'ordinary', clientMessageId: 'one' }, standardCookie)).status,
      200,
    );
    const image = 'data:image/png;base64,' + data.toString('base64');
    const { revision } = await (await request('/hh-account/session', {}, standardCookie)).json();
    const readStandardImage = (path, cookie = standardCookie, conversationId) =>
      request(
        imagePath,
        {
          method: 'POST',
          headers: {
            origin: service.origin,
            'content-type': 'application/json',
            'x-hh-identity': revision,
          },
          body: JSON.stringify({ path, conversationId }),
        },
        cookie,
      );
    assert.equal(await (await readStandardImage(file)).json(), image);
    assert.equal(await (await readStandardImage(file, standardCookie, 'sample')).json(), image);
    assert.equal((await readStandardImage(outside)).status, 404);
    assert.equal((await readStandardImage(file, '')).status, 401);
    assert.equal((await request('/hh-api/v1/runtime-extension', {}, standardCookie)).status, 403);
    assert.equal((await post('/hh-api/v1/plugins/install', {}, standardCookie)).status, 403);

    const unusedStandardInvite = await issueInvite();
    assert.equal(
      (await post('/bridge/login', { method: 'invite', credential: unusedStandardInvite })).status,
      200,
    );
    assert.equal(
      (await post('/bridge/login', { method: 'invite', credential: unusedStandardInvite })).status,
      401,
    );
    const sealedKey = await sealed({ type: 'login', method: 'key', credential: key });
    assert.equal(sealedKey.data.status, 200);
    assert.equal((await post(apiPath, {}, sealedKey.cookie)).status, 403);
    assert.equal((await readStandardImage(file, sealedKey.cookie)).status, 403);
    const sealedSession = await sealed(
      { type: 'request', method: 'GET', path: '/hh-account/session' },
      sealedKey.cookie,
    );
    const sealedImage = await sealed(
      {
        type: 'request',
        method: 'POST',
        path: imagePath,
        identity: sealedSession.data.body.revision,
        body: { path: file },
      },
      sealedKey.cookie,
    );
    assert.equal(sealedImage.data.status, 200);
    assert.equal(sealedImage.data.body, image);

    const sealedInvite = await sealed({
      type: 'login',
      method: 'invite',
      credential: await issueInvite(),
    });
    assert.equal(sealedInvite.data.status, 200);
    const envelope = await seal({
      type: 'request',
      method: 'POST',
      path: apiPath,
      body: { text: 'inner payload', clientMessageId: 'two' },
    });
    assert.ok(!envelope.includes('inner payload'));
    const sealedResponse = await sendSealed(envelope, sealedInvite.cookie);
    assert.equal(sealedResponse.headers.get('content-type'), encoding);
    const raw = await sealedResponse.text();
    assert.ok(!raw.includes('expected'));
    assert.equal((await decrypt(client.privateKey, purposes.response, raw)).status, 200);
    assert.equal((await sendSealed(envelope, sealedInvite.cookie)).status, 409);
    assert.equal(
      (await sendSealed(envelope.slice(0, -12) + 'AAAAAAAAAAAA', sealedInvite.cookie)).status,
      400,
    );
    assert.equal(sends, 2);

    const stream = randomUUID();
    const ws = new WebSocket(service.origin.replace('http:', 'ws:') + '/bridge/sealed-sync', {
      headers: { origin: service.origin, cookie: sealedInvite.cookie },
    });
    await once(ws, 'open');
    const next = once(ws, 'message');
    ws.send(
      await encrypt(serverKey, purposes.syncRequest, {
        id: randomUUID(),
        at: Date.now(),
        stream,
        number: 0,
        replyKey: client.publicJwk,
        frame: { type: 'auth' },
      }),
    );
    const [encryptedEvent] = await next;
    assert.ok(!encryptedEvent.toString().includes('fixture-update'));
    const event = await decrypt(client.privateKey, purposes.syncResponse, encryptedEvent);
    assert.deepEqual(event, {
      stream,
      number: 0,
      frame: { type: 'invalidate', cursor: 'fixture-update' },
    });

    await admin({ action: 'key' });
    assert.equal((await post('/bridge/login', { method: 'key', credential: key })).status, 401);
    assert.equal((await request('/hh-api/v1/agents', {}, standardCookie)).status, 200);
    const sessions = await admin({ action: 'list' });
    const device = sessions.devices.find((entry) => entry.online);
    assert.equal(device.mode, 'sealed');
    const disconnected = once(ws, 'close');
    assert.deepEqual(await admin({ action: 'revoke', id: device.id }), { revoked: true });
    await disconnected;
    assert.equal(
      (
        await sealed(
          { type: 'request', method: 'GET', path: '/hh-api/v1/agents' },
          sealedInvite.cookie,
        )
      ).data.status,
      401,
    );
    assert.equal((await post('/hh-account/logout', {}, standardCookie)).status, 200);
    assert.equal((await request('/hh-api/v1/agents', {}, standardCookie)).status, 401);
  },
);

test('Access key policy, one-time expiration, and path validation', async () => {
  const base = await mkdtemp(join(tmpdir(), 'hh-bridge-store-'));
  try {
    assert.equal(validAccessKey('123456781234567812345678'), false);
    assert.equal(validAccessKey('Ab7xyFg0NQ-zvVtHkMp2uU6J'), true);
    let clock = 60_000;
    const sessions = sessionStore(join(base, 'state'), () => clock);
    const { value, expiresAt } = sessions.invite();
    clock = expiresAt;
    assert.equal(
      await sessions.login({ method: 'invite', credential: value }, 'standard'),
      undefined,
    );
    const key = await sessions.rotate();
    const granted = await sessions.login(
      { method: 'key', credential: key, name: 'Browser' },
      'sealed',
    );
    const restarted = sessionStore(join(base, 'state'), () => clock);
    assert.equal(restarted.deviceId, sessions.deviceId);
    assert.equal(restarted.session(granted.token)?.id, granted.device.id);
    await restarted.rotate();
    assert.equal(restarted.session(granted.token)?.mode, 'sealed');
    assert.equal(await restarted.login({ method: 'key', credential: key }, 'sealed'), undefined);

    // DoS IP blacklist: 3 failures -> 1h block, 5 consecutive failures -> 24h block, manual unblock.
    const attacker = '10.0.0.99';
    assert.equal(restarted.isBlocked(attacker), null);
    restarted.recordFailure(attacker, 'BadPhone');
    restarted.recordFailure(attacker, 'BadPhone');
    assert.equal(restarted.isBlocked(attacker), null);
    const ban1h = restarted.recordFailure(attacker, 'BadPhone');
    assert.equal(ban1h.failures, 3);
    assert.equal(ban1h.blockedUntil, clock + 60 * 60 * 1000);
    assert.ok(restarted.isBlocked(attacker));
    assert.equal(restarted.blockedList().length, 1);
    assert.equal(restarted.blockedList()[0].durationHours, 1);

    // Persistence across restart while banned.
    const reloaded = sessionStore(join(base, 'state'), () => clock);
    assert.ok(restarted.isBlocked(attacker));
    assert.ok(reloaded.isBlocked(attacker));

    // Advance past 1h ban; 2 more consecutive failures hit 5 -> 24h ban.
    clock += 60 * 60 * 1000 + 1000;
    assert.equal(reloaded.isBlocked(attacker), null);
    reloaded.recordFailure(attacker, 'BadPhone');
    const ban24h = reloaded.recordFailure(attacker, 'BadPhone');
    assert.equal(ban24h.failures, 5);
    assert.equal(ban24h.blockedUntil, clock + 24 * 60 * 60 * 1000);
    assert.equal(reloaded.blockedList()[0].durationHours, 24);

    // Manual unblock removes IP from blacklist immediately.
    assert.equal(reloaded.unblock(attacker), true);
    assert.equal(reloaded.isBlocked(attacker), null);
    assert.equal(reloaded.blockedList().length, 0);

    assert.equal(productPath('POST', '/v1/chat/conversations/sample/messages'), true);
    assert.equal(productPath('GET', '/v1/chat/conversations/..'), false);
    assert.equal(productPath('POST', '/v1/runtime-tools/invoke'), false);
    assert.equal(productPath('GET', '/v1/chat/conversations/%2e%2e'), false);
    assert.equal(productPath('GET', 'https://other.invalid/v1/agents'), false);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
