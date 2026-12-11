import { createServer as httpServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { createServer as netServer } from 'node:net';
import { chmod, lstat, readFile, realpath, unlink } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { localImagePath, readChatImage } from './chat-image.mjs';
import { inspectTlsMaterial } from './configuration.mjs';
import { decrypt, encrypt, encoding, newIdentity, publicKey, purposes } from './crypto.mjs';
import { productPath, runtimeClient } from './routes.mjs';
import { adminSocketPath, sessionStore } from './sessions.mjs';
import { attachSync } from './sync.mjs';

const maxAge = 180 * 24 * 60 * 60;
const cookieName = (tls) => (tls ? '__Host-hh_web_access' : 'hh_web_access_dev');
const styles = "style-src 'self' 'unsafe-inline'";

export function deny(status, code) {
  return Object.assign(new Error(code), { status, code });
}

export function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

async function readBody(req, type, max = 256 * 1024) {
  if (req.headers['content-type']?.split(';')[0].trim() !== type)
    throw deny(415, 'invalid_content_type');
  if (Number(req.headers['content-length'] ?? '0') > max) throw deny(413, 'too_large');
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > max) throw deny(413, 'too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function jsonBody(req, max) {
  try {
    return JSON.parse(await readBody(req, 'application/json', max));
  } catch (error) {
    if (error.status) throw error;
    throw deny(400, 'invalid_request');
  }
}

const types = new Map([
  ['.js', 'text/javascript'],
  ['.css', 'text/css'],
  ['.png', 'image/png'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.json', 'application/json; charset=utf-8'],
]);

function replayGuard(now) {
  const ids = new Map();
  return (message) => {
    const time = now();
    for (const [id, expiry] of ids) {
      if (expiry > time) break;
      ids.delete(id);
    }
    if (
      !/^[a-f0-9-]{36}$/.test(message?.id ?? '') ||
      !Number.isSafeInteger(message.at) ||
      Math.abs(time - message.at) > 30_000
    )
      throw deny(400, 'invalid_envelope');
    if (ids.has(message.id)) throw deny(409, 'replayed_request');
    if (ids.size >= 8192) throw deny(429, 'too_many_requests');
    ids.set(message.id, time + 60_000);
  };
}

export async function startBridge(options) {
  const upstream = runtimeClient(options.connection);
  const assets = await realpath(options.assets);
  const product = await readFile(join(assets, 'index.html'), 'utf8');
  const bootstrap = await readFile(new URL('./public/index.html', import.meta.url));
  const style = await readFile(new URL('./public/style.css', import.meta.url));
  const store = sessionStore(options.directory);
  const identity = await newIdentity();
  const replay = replayGuard(Date.now);
  const tls = Boolean(options.tls);
  const protocol = tls ? 'https:' : 'http:';
  const localHosts = ['127.0.0.1', '[::1]', 'localhost'];
  const name = cookieName(tls);
  const host = options.host ?? '127.0.0.1';
  const defaultOrigin = `${protocol}//${host === '::1' ? '[::1]' : '127.0.0.1'}`;
  const origin = new URL(options.origin ?? defaultOrigin);
  if (
    origin.protocol !== protocol ||
    origin.href !== origin.origin + '/' ||
    (!tls && (!localHosts.includes(origin.hostname) || !['127.0.0.1', '::1'].includes(host)))
  )
    throw new Error('HTTP is loopback-only and the public origin must be exact');
  let certInfo = null;
  if (tls) {
    certInfo = inspectTlsMaterial(options.tls.cert, options.tls.key, origin.origin);
  }
  let publicOrigin = origin.origin;
  let currentHost = origin.host;

  const session = (req) => {
    const values = (req.headers.cookie ?? '').split(';').map((part) => part.trim());
    return store.session(
      values.find((part) => part.startsWith(name + '='))?.slice(name.length + 1),
    );
  };
  const cookie = (token) =>
    `${name}=${token ?? ''}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? maxAge : 0}${tls ? '; Secure' : ''}`;
  const authorized = (req) => {
    const device = session(req);
    if (!device) throw deny(401, 'unauthenticated');
    store.seen(device);
    return device;
  };

  async function authorizeLogin(req, res, input, mode) {
    const ip = req.socket.remoteAddress ?? 'unknown';
    if (store.isBlocked(ip)) throw deny(429, 'ip_blocked');
    if (!store.attempt(ip)) throw deny(429, 'rate_limited');
    if (!input || typeof input !== 'object') throw deny(400, 'invalid_request');
    const granted = await store.login(input, mode);
    if (!granted) {
      const state = store.recordFailure(ip, input.name);
      if (state.blockedUntil > Date.now()) throw deny(429, 'ip_blocked');
      throw deny(401, 'invalid_credential');
    }
    store.clearFailure(ip);
    res.setHeader('Set-Cookie', cookie(granted.token));
    return { status: 200, body: { ok: true } };
  }

  let imageReads = 0;

  async function imagePreview(body, agentId) {
    if (!localImagePath(body?.path)) throw deny(400, 'invalid_request');
    const conversationId = body.conversationId;
    if (
      conversationId !== undefined &&
      (typeof conversationId !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(conversationId))
    )
      throw deny(400, 'invalid_request');
    if (imageReads >= 4) throw deny(429, 'too_many_requests');
    imageReads++;
    try {
      const route = conversationId
        ? '/v1/chat/conversations/' + conversationId + '/file-roots'
        : '/v1/me/workspace';
      const result = await upstream.json('GET', route, undefined, agentId);
      if (result.status !== 200) throw deny(404, 'image_unavailable');
      const roots = conversationId ? result.body?.roots : [result.body?.workspace];
      if (!Array.isArray(roots) || roots.length > 16) throw deny(404, 'image_unavailable');
      const image = await readChatImage(body.path, roots).catch(() => null);
      if (!image) throw deny(404, 'image_unavailable');
      return { status: 200, body: image };
    } finally {
      imageReads--;
    }
  }

  async function dispatch(req, res, operation, mode) {
    if (!operation || typeof operation !== 'object') throw deny(400, 'invalid_request');
    if (operation.type === 'login') return authorizeLogin(req, res, operation, mode);
    const device = authorized(req);
    if (device.mode !== mode) throw deny(403, 'transport_mismatch');
    if (operation.type === 'logout') {
      store.revoke(device.id);
      closeDevice(device.id);
      res.setHeader('Set-Cookie', cookie());
      return { status: 200, body: { ok: true } };
    }
    if (operation.type !== 'request') throw deny(400, 'invalid_request');
    const { method, path, body } = operation;
    const revision = device.revision ?? device.id;
    const agentId = device.agentId ?? upstream.agentId;
    if (operation.identity && operation.identity !== revision) throw deny(409, 'identity_changed');
    if (method === 'GET' && /^\/hh-account\/session(?:\?verifyProvider=0)?$/.test(path)) {
      const result = await upstream.json('GET', '/v1/auth/session', undefined, agentId);
      return result.status !== 200
        ? result
        : {
            status: 200,
            body: { session: result.body, revision, serviceId: store.deviceId },
          };
    }
    if (method === 'GET' && path === '/hh-account/providers')
      return { status: 200, body: { items: [] } };
    if (method === 'POST' && path === '/hh-account/selectAgent') {
      if (operation.identity !== revision) throw deny(409, 'identity_changed');
      if (typeof body?.agentId !== 'string' || !/^[A-Za-z0-9_.:-]{1,160}$/.test(body.agentId))
        throw deny(400, 'invalid_request');
      const result = await upstream.json('GET', '/v1/auth/session', undefined, body.agentId);
      if (result.status !== 200) return result;
      if (session(req) !== device || (device.revision ?? device.id) !== revision)
        throw deny(409, 'identity_changed');
      store.selectAgent(device, body.agentId);
      closeDevice(device.id);
      return { status: 200, body: { ok: true } };
    }
    if (method === 'POST' && path === '/hh-account/updateProfile') {
      if (operation.identity !== revision) throw deny(409, 'identity_changed');
      return upstream.json('POST', '/v1/auth/profile', body, agentId);
    }
    if (method === 'POST' && path === '/hh-attachments/image') {
      if (operation.identity !== revision) throw deny(409, 'identity_changed');
      const result = await imagePreview(body, agentId);
      if (session(req) !== device || (device.revision ?? device.id) !== revision)
        throw deny(409, 'identity_changed');
      return result;
    }
    const target = typeof path === 'string' && path.startsWith('/hh-api/') ? path.slice(7) : '';
    if (!productPath(method, target)) throw deny(403, 'operation_not_available');
    const result = await upstream.json(method, target, body, agentId);
    if (session(req) !== device || (device.revision ?? device.id) !== revision)
      throw deny(409, 'identity_changed');
    return result;
  }

  async function asset(path, res) {
    if (
      !/^\/(?:(?:assets|hh-default-pet|onboarding)\/[A-Za-z0-9._/-]+|(?:hh-[a-z0-9-]+|hi-harness-wordmark|source-[a-z0-9-]+|chrome|composio|ego-lite)\.(?:png|svg|gif|webp|ico))$/.test(
        path,
      ) ||
      path.length > 300 ||
      path.split('/').some((part) => part === '..' || part === '.')
    )
      throw deny(404, 'not_found');
    const type = types.get(extname(path));
    if (!type) throw deny(404, 'not_found');
    let target;
    try {
      target = await realpath(join(assets, path));
    } catch {
      throw deny(404, 'not_found');
    }
    if (!target.startsWith(assets + sep)) throw deny(404, 'not_found');
    send(res, 200, await readFile(target), type);
  }

  async function request(req, res) {
    for (const [header, value] of Object.entries({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'self'; script-src 'self'; ${styles}; connect-src 'self' ${publicOrigin.replace(/^http/, 'ws')}; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    }))
      res.setHeader(header, value);
    try {
      if (
        req.headers.host !== currentHost ||
        (req.headers.origin && req.headers.origin !== publicOrigin) ||
        (req.method === 'POST' && req.headers.origin !== publicOrigin)
      )
        throw deny(403, 'forbidden');
      if (
        !req.url?.startsWith('/') ||
        req.url.startsWith('//') ||
        req.url.includes('\\') ||
        req.url.length > 4096
      )
        throw deny(400, 'invalid_request');
      const path = req.url.split('?')[0];
      if (req.method === 'GET') {
        if (path === '/') return send(res, 200, bootstrap, 'text/html; charset=utf-8');
        if (path === '/bridge/client.js') return send(res, 200, options.client, 'text/javascript');
        if (path === '/bridge/style.css') return send(res, 200, style, 'text/css');
        if (path === '/bridge/transport-key') return send(res, 200, identity.publicJwk);
        if (path === '/app') {
          const device = session(req);
          if (!device) {
            res.writeHead(303, { Location: '/' });
            return res.end();
          }
          const html = product.replace(
            '<head>',
            '<head><meta name="hh-web-access-mode" content="' +
              device.mode +
              '"><script type="module" src="/bridge/client.js"></script>',
          );
          return send(res, 200, html, 'text/html; charset=utf-8');
        }
      }
      if (path === '/bridge/sealed' && req.method === 'POST') {
        let input;
        let key;
        try {
          input = await decrypt(
            identity.privateKey,
            purposes.request,
            await readBody(req, encoding),
          );
          replay(input);
          key = await publicKey(input.replyKey);
        } catch (error) {
          if (error.status) throw error;
          throw deny(400, 'invalid_envelope');
        }
        let result;
        try {
          result = await dispatch(req, res, input.operation, 'sealed');
        } catch (error) {
          result = {
            status: error.status ?? 502,
            body: { error: error.code ?? 'runtime_unavailable' },
          };
        }
        return send(
          res,
          200,
          await encrypt(key, purposes.response, { id: input.id, ...result }),
          encoding,
        );
      }
      if (
        ((path === '/bridge/login' || path === '/hh-account/logout') && req.method === 'POST') ||
        path.startsWith('/hh-api/') ||
        path.startsWith('/hh-account/') ||
        path === '/hh-attachments/image'
      ) {
        if (!['GET', 'POST'].includes(req.method)) throw deny(405, 'method_not_allowed');
        const body = req.method === 'POST' ? await jsonBody(req) : undefined;
        const operation =
          path === '/bridge/login'
            ? { ...body, type: 'login' }
            : path === '/hh-account/logout' && req.method === 'POST'
              ? { type: 'logout' }
              : {
                  type: 'request',
                  method: req.method,
                  path: req.url,
                  body,
                  identity: req.headers['x-hh-identity'],
                };
        const result = await dispatch(req, res, operation, 'standard');
        return send(res, result.status, result.body);
      }
      if (req.method === 'GET' && session(req)) return await asset(path, res);
      throw deny(404, 'not_found');
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error.status === 413) res.setHeader('Connection', 'close');
      send(res, error.status ?? 502, { error: error.status ? error.code : 'runtime_unavailable' });
    }
  }

  const server = tls
    ? httpsServer({ ...options.tls, minVersion: 'TLSv1.2' }, request)
    : httpServer(request);
  server.headersTimeout = 10_000;
  server.requestTimeout = 20_000;
  server.maxHeadersCount = 48;
  server.maxConnections = 100;
  const { closeDevice, online, closeSockets } = attachSync(server, {
    getOrigin: () => publicOrigin,
    getHost: () => currentHost,
    session,
    store,
    upstream,
    identity,
    replay,
  });

  async function manage(command) {
    switch (command.action) {
      case 'key':
        return { key: await store.rotate(command.key) };
      case 'invite': {
        const { value, expiresAt } = store.invite();
        return { url: publicOrigin + '/#invite=' + value, expiresAt };
      }
      case 'list':
        return {
          deviceId: store.deviceId,
          configured: store.hasKey(),
          devices: store.list().map((device) => ({ ...device, online: online(device.id) })),
          blocked: store.blockedList(),
        };
      case 'revoke': {
        const revoked = store.revoke(command.id);
        if (revoked) closeDevice(command.id);
        return { revoked };
      }
      case 'unblock':
        return { unblocked: store.unblock(command.ip) };
      default:
        throw new Error('Invalid admin action');
    }
  }

  const admin =
    options.adminSocket === false ? undefined : await openAdminSocket(options.directory, manage);
  try {
    await listen(server, options.port ?? (origin.port ? Number(origin.port) : 0), host);
  } catch (error) {
    await admin?.close();
    throw error;
  }
  origin.port = String(server.address().port);
  currentHost = origin.host;
  publicOrigin = origin.origin;
  return {
    origin: publicOrigin,
    adminPath: admin?.path,
    get certInfo() {
      return certInfo;
    },
    updateTls(nextTls) {
      if (!tls) throw new Error('Bridge is not running in HTTPS mode');
      const nextInfo = inspectTlsMaterial(nextTls.cert, nextTls.key, publicOrigin);
      server.setSecureContext({ cert: nextTls.cert, key: nextTls.key, minVersion: 'TLSv1.2' });
      certInfo = nextInfo;
      return certInfo;
    },
    manage,
    async close() {
      closeSockets();
      server.closeAllConnections?.();
      await Promise.all([admin?.close(), new Promise((resolve) => server.close(resolve))]);
    },
  };
}

function listen(target, ...args) {
  return new Promise((resolve, reject) => {
    target.once('error', reject);
    target.listen(...args, () => {
      target.off('error', reject);
      resolve();
    });
  });
}

async function openAdminSocket(directory, manage) {
  const isNamedPipe = process.platform === 'win32';
  const adminPath = adminSocketPath(directory);
  if (!isNamedPipe) {
    try {
      await lstat(adminPath);
      throw new Error('An admin socket already exists in this data directory');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const admin = netServer((socket) => {
    socket.setTimeout(3000, () => socket.destroy());
    socket.setEncoding('utf8');
    let input = '';
    socket.on('error', () => socket.destroy());
    socket.on('data', (chunk) => {
      input += chunk;
      if (input.length > 4096) return socket.destroy();
      if (!input.includes('\n')) return;
      void (async () => {
        try {
          const command = JSON.parse(input.split('\n')[0]);
          socket.end(JSON.stringify(await manage(command)) + '\n');
        } catch (error) {
          socket.end(JSON.stringify({ error: error.message }) + '\n');
        }
      })();
    });
  });
  const removeSocket = async () => {
    if (!isNamedPipe) {
      await unlink(adminPath).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
  };
  if (isNamedPipe) {
    await listen(admin, { path: adminPath, exclusive: true });
  } else {
    await listen(admin, adminPath);
    try {
      await chmod(adminPath, 0o600);
    } catch (error) {
      await new Promise((resolve) => admin.close(resolve));
      await removeSocket();
      throw error;
    }
  }
  return {
    path: adminPath,
    async close() {
      await new Promise((resolve) => admin.close(resolve));
      await removeSocket();
    },
  };
}
