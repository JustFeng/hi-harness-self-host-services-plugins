import { readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import QRCode from 'qrcode';
import {
  detectLanOrigins,
  generateLocalTlsMaterial,
  inspectCaCertificate,
  inspectTlsMaterial,
  resolveRuntimeOptions,
  writeFileAtomic,
} from './configuration.mjs';
import { runtimeClient } from './routes.mjs';
import { sessionStore } from './sessions.mjs';
import { startBridge } from './server.mjs';

const capabilities = ['http:register', 'storage:read', 'storage:write'];
const loopbackHosts = new Set(['127.0.0.1', '::1']);
const localOrigins = new Set(['127.0.0.1', '[::1]', 'localhost']);

function fail(code, message, messageEn) {
  return { status: 200, body: { ok: false, code, message, messageEn } };
}

function ok(data) {
  return { status: 200, body: { ok: true, ...data } };
}

function tlsErrorResponse(error) {
  switch (error?.code) {
    case 'invalid_certificate':
      return fail(
        'invalid_certificate',
        '证书内容无效，请提供 PEM 格式的 X.509 证书。',
        'Invalid TLS certificate. Provide a valid PEM-encoded X.509 certificate.',
      );
    case 'invalid_private_key':
      return fail(
        'invalid_private_key',
        '私钥内容无效，请提供 PEM 格式的私钥文件。',
        'Invalid TLS private key. Provide a valid PEM-encoded private key.',
      );
    case 'tls_key_mismatch':
      return fail(
        'tls_key_mismatch',
        '私钥与证书公钥不匹配，请核对后重试。',
        'The private key does not match the certificate public key.',
      );
    case 'tls_expired':
      return fail(
        'tls_expired',
        '证书尚未生效或已过期。',
        'The TLS certificate is expired or not yet valid.',
      );
    case 'tls_host_mismatch':
      return fail(
        'tls_host_mismatch',
        '证书域名或 IP 与配置的外部 HTTPS 地址不匹配。',
        'The TLS certificate does not match the configured HTTPS origin host.',
      );
    case 'ENOENT':
      return fail(
        'tls_file_not_found',
        '找不到指定的证书或私钥文件，请检查路径。',
        'Certificate or private key file was not found.',
      );
    default:
      return fail(
        'tls_invalid',
        '无法读取或验证 TLS 证书和私钥。',
        'Could not load or verify the TLS certificate and private key.',
      );
  }
}

async function readBoundedTlsFile(filePath, maxBytes = 64 * 1024) {
  const resolved = resolve(filePath);
  const info = await stat(resolved);
  if (!info.isFile() || info.size > maxBytes) {
    throw Object.assign(new Error('TLS material must be a regular file under 64 KB'), {
      code: 'tls_invalid',
    });
  }
  return readFile(resolved);
}

async function writePrivateAtomic(directory, filename, content) {
  return writeFileAtomic(directory, filename, content, 0o600);
}

function normalizeSettings(raw, fallback) {
  const mode = raw?.mode === 'https' || (!raw?.mode && fallback.tls) ? 'https' : 'http';
  const host =
    typeof raw?.host === 'string' && raw.host.trim()
      ? raw.host.trim()
      : (fallback.host ?? '127.0.0.1');
  const port = Number.isInteger(raw?.port) ? raw.port : (fallback.port ?? 0);
  const origin =
    typeof raw?.origin === 'string' && raw.origin.trim()
      ? raw.origin.trim()
      : (fallback.origin ?? '');
  const tlsSource =
    raw?.tlsSource === 'imported' || raw?.tlsSource === 'paths'
      ? raw.tlsSource
      : fallback.tlsPaths
        ? 'paths'
        : 'paths';
  const certPath =
    typeof raw?.certPath === 'string' ? raw.certPath : (fallback.tlsPaths?.cert ?? '');
  const keyPath = typeof raw?.keyPath === 'string' ? raw.keyPath : (fallback.tlsPaths?.key ?? '');
  return { mode, host, port, origin, tlsSource, certPath, keyPath };
}

function validateOrigin(mode, host, originInput) {
  const trimmed = typeof originInput === 'string' ? originInput.trim().replace(/\/$/, '') : '';
  if (mode === 'http') {
    if (!loopbackHosts.has(host)) {
      return {
        error: fail(
          'http_loopback_only',
          'HTTP 模式仅允许监听回环地址（127.0.0.1 或 ::1）；跨设备访问请切换到 HTTPS。',
          'HTTP mode only allows loopback hosts (127.0.0.1 or ::1). Switch to HTTPS for remote access.',
        ),
      };
    }
    if (!trimmed) return { origin: '' };
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return {
        error: fail('invalid_origin', '访问地址格式无效。', 'Invalid origin URL.'),
      };
    }
    if (
      parsed.protocol !== 'http:' ||
      parsed.href !== parsed.origin + '/' ||
      !localOrigins.has(parsed.hostname)
    ) {
      return {
        error: fail(
          'http_loopback_only',
          'HTTP 模式仅允许本机回环地址（如 http://127.0.0.1）。',
          'HTTP mode only allows loopback origins (for example http://127.0.0.1).',
        ),
      };
    }
    return { origin: parsed.origin };
  }

  if (!trimmed) {
    return {
      error: fail(
        'origin_required',
        'HTTPS 模式必须填写外部访问地址（例如 https://mac.local）。',
        'HTTPS mode requires an exact public origin (for example https://mac.local).',
      ),
    };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      error: fail(
        'invalid_origin',
        '外部 HTTPS 地址格式无效，请使用 https://主机名 形式。',
        'Invalid HTTPS origin. Use https://hostname format.',
      ),
    };
  }
  if (parsed.protocol !== 'https:' || parsed.href !== parsed.origin + '/') {
    return {
      error: fail(
        'invalid_origin',
        '外部 HTTPS 地址必须以 https:// 开头且不能包含路径或参数。',
        'HTTPS origin must start with https:// and contain no path or query.',
      ),
    };
  }
  return { origin: parsed.origin };
}

export const bridgeExtension = {
  manifest: {
    id: 'self-host-services',
    name: '外部访问服务',
    description: '在侧栏的「外部访问服务」页面启动和管理本机 Web 直连访问。',
    localization: {
      defaultLocale: 'zh-CN',
      translations: {
        en: {
          name: 'Self-host services',
          description: 'Start and manage direct Web access from Self-host services in the sidebar.',
        },
      },
    },
    kind: 'extension',
    version: '0.1.1',
    contractVersion: 1,
    implementation: 'implemented',
    capabilities,
  },
  async create(api) {
    const options = await resolveRuntimeOptions(api.request);
    const scope = api.request.scope;
    let owner = options.owner;
    if (!owner && options.connection) {
      const upstream = runtimeClient(options.connection);
      const session = await upstream.json('GET', '/v1/auth/session');
      if (session.status === 200 && session.body?.account) {
        owner = {
          tenantId: session.body.account.tenantId,
          accountId: session.body.account.accountId,
          agentId: options.connection.agentId ?? session.body.agent?.agentId ?? 'default',
        };
      }
    }
    if (
      !owner ||
      scope.tenantId !== owner.tenantId ||
      scope.accountId !== owner.accountId ||
      scope.agentId !== (owner.agentId ?? options.connection?.agentId ?? 'default')
    )
      throw new Error('Web access can only be enabled by the configured local Agent');

    const settingsId = 'listener';
    let loaded = false;
    let revision = null;
    let settings = normalizeSettings(null, options);
    let bridge;
    let pending = Promise.resolve();

    async function ensureSettingsLoaded() {
      if (loaded) return;
      const saved = await api.storage.get(settingsId);
      revision = saved?.revision ?? null;
      settings = normalizeSettings(saved?.value, options);
      loaded = true;
    }

    const tlsDir = join(options.directory, 'tls');
    const importedCertFile = join(tlsDir, 'cert.pem');
    const importedKeyFile = join(tlsDir, 'key.pem');
    const generatedCaFile = join(tlsDir, 'ca.crt');

    function serialize(task) {
      const operation = pending.then(task);
      pending = operation.catch(() => {});
      return operation;
    }

    async function readTlsFor(config) {
      if (config.mode !== 'https') return undefined;
      if (config.tlsSource === 'imported') {
        const [cert, key] = await Promise.all([
          readFile(importedCertFile),
          readFile(importedKeyFile),
        ]);
        return { cert, key };
      }
      if (!config.certPath || !config.keyPath) {
        throw Object.assign(new Error('Missing certificate or private key path'), {
          code: 'ENOENT',
        });
      }
      const [cert, key] = await Promise.all([
        readBoundedTlsFile(config.certPath),
        readBoundedTlsFile(config.keyPath),
      ]);
      return { cert, key };
    }

    async function inspectSavedCert(config) {
      if (bridge?.certInfo) return bridge.certInfo;
      if (config.mode !== 'https') return null;
      try {
        const tls = await readTlsFor(config);
        return tls ? inspectTlsMaterial(tls.cert, tls.key, config.origin || undefined) : null;
      } catch {
        return null;
      }
    }

    async function readStoreSummary() {
      if (bridge) return bridge.manage({ action: 'list' });
      const store = sessionStore(options.directory);
      return {
        deviceId: store.deviceId,
        configured: store.hasKey(),
        devices: store.list().map((device) => ({ ...device, online: false })),
        blocked: store.blockedList(),
      };
    }

    async function status() {
      const summary = await readStoreSummary();
      const certInfo = await inspectSavedCert(settings);
      const caInfo = await inspectCaCertificate(generatedCaFile);
      const lanOrigins = detectLanOrigins();
      return {
        running: Boolean(bridge),
        url: bridge?.origin ?? null,
        tls: settings.mode === 'https',
        host: settings.host,
        port: settings.port,
        suggestedOrigin: lanOrigins[0] ?? 'https://127.0.0.1',
        lanOrigins,
        settings: {
          mode: settings.mode,
          host: settings.host,
          port: settings.port,
          origin: settings.origin,
          tlsSource: settings.tlsSource,
          certPath: settings.tlsSource === 'paths' ? settings.certPath : '',
          keyPath: settings.tlsSource === 'paths' ? settings.keyPath : '',
          hasImportedTls: settings.tlsSource === 'imported' && Boolean(certInfo),
        },
        certInfo,
        caInfo,
        ...summary,
      };
    }

    async function saveSettings(next) {
      const updated = await api.storage.put({
        id: settingsId,
        expectedRevision: revision,
        value: next,
      });
      revision = updated.revision;
      settings = next;
    }

    async function stop() {
      const running = bridge;
      bridge = undefined;
      await running?.close();
    }

    async function readFreshConnection() {
      const connection = options.connectionFile
        ? JSON.parse(await readFile(options.connectionFile, 'utf8'))
        : options.connection;
      if (
        !connection ||
        (connection.agentId ?? 'default') !== scope.agentId ||
        (connection.scope &&
          (connection.scope.tenantId !== scope.tenantId ||
            connection.scope.accountId !== scope.accountId ||
            connection.scope.agentId !== scope.agentId))
      ) {
        throw new Error('Runtime connection does not match the configured Agent');
      }
      const session = await runtimeClient(connection).json('GET', '/v1/auth/session');
      if (
        session.status !== 200 ||
        session.body?.account?.tenantId !== scope.tenantId ||
        session.body?.account?.accountId !== scope.accountId
      ) {
        throw new Error('The local Runtime connection could not be authenticated');
      }
      return connection;
    }

    async function resolveIncomingTls(input, targetOrigin, current) {
      const source =
        input?.tlsSource === 'imported' || input?.tlsSource === 'paths'
          ? input.tlsSource
          : current.tlsSource;
      if (source === 'imported') {
        const certPem = typeof input?.certPem === 'string' ? input.certPem.trim() : '';
        const keyPem = typeof input?.keyPem === 'string' ? input.keyPem.trim() : '';
        if (certPem || keyPem) {
          if (!certPem || !keyPem) {
            throw Object.assign(new Error('Provide both certificate and private key PEM'), {
              code: !certPem ? 'invalid_certificate' : 'invalid_private_key',
            });
          }
          const certBuf = Buffer.from(certPem + '\n', 'utf8');
          const keyBuf = Buffer.from(keyPem + '\n', 'utf8');
          const info = inspectTlsMaterial(certBuf, keyBuf, targetOrigin);
          return {
            source: 'imported',
            cert: certBuf,
            key: keyBuf,
            info,
            writeImported: true,
            certPath: '',
            keyPath: '',
          };
        }
        const [certBuf, keyBuf] = await Promise.all([
          readFile(importedCertFile),
          readFile(importedKeyFile),
        ]);
        const info = inspectTlsMaterial(certBuf, keyBuf, targetOrigin);
        return {
          source: 'imported',
          cert: certBuf,
          key: keyBuf,
          info,
          writeImported: false,
          certPath: '',
          keyPath: '',
        };
      }

      const certPath =
        typeof input?.certPath === 'string' ? input.certPath.trim() : current.certPath;
      const keyPath = typeof input?.keyPath === 'string' ? input.keyPath.trim() : current.keyPath;
      if (!certPath || !keyPath) {
        throw Object.assign(new Error('Missing certificate or private key path'), {
          code: 'ENOENT',
        });
      }
      const [certBuf, keyBuf] = await Promise.all([
        readBoundedTlsFile(certPath),
        readBoundedTlsFile(keyPath),
      ]);
      const info = inspectTlsMaterial(certBuf, keyBuf, targetOrigin);
      return {
        source: 'paths',
        cert: certBuf,
        key: keyBuf,
        info,
        writeImported: false,
        certPath: resolve(certPath),
        keyPath: resolve(keyPath),
      };
    }

    function post(path, handler) {
      api.http.register({
        method: 'POST',
        path,
        handle: (request) =>
          serialize(async () => {
            await ensureSettingsLoaded();
            return handler(request.body);
          }),
      });
    }

    api.http.register({
      method: 'GET',
      path: '/status',
      handle: () =>
        serialize(async () => {
          await ensureSettingsLoaded();
          return ok({ status: await status() });
        }),
    });

    api.http.register({
      method: 'GET',
      path: '/ca-cert',
      handle: () =>
        serialize(async () => {
          await ensureSettingsLoaded();
          try {
            const pem = await readFile(generatedCaFile, 'utf8');
            return ok({ pem, path: generatedCaFile });
          } catch {
            return fail(
              'ca_not_found',
              '尚未生成本机根证书，请先点击「自动生成本机证书」。',
              'No local root CA generated yet. Click Auto-generate certificate first.',
            );
          }
        }),
    });

    post('/tls-generate', async (input) => {
      const targetOrigin =
        bridge && settings.mode === 'https'
          ? settings.origin
          : typeof input?.origin === 'string' && input.origin.trim()
            ? input.origin.trim()
            : settings.origin || detectLanOrigins()[0] || 'https://127.0.0.1';
      const originCheck = validateOrigin('https', settings.host, targetOrigin);
      if (originCheck.error) return originCheck.error;

      let generated;
      try {
        generated = await generateLocalTlsMaterial(tlsDir, originCheck.origin);
      } catch (error) {
        return tlsErrorResponse(error);
      }
      if (bridge && settings.mode === 'https') {
        try {
          bridge.updateTls({ cert: generated.cert, key: generated.key });
        } catch (error) {
          return tlsErrorResponse(error);
        }
      }
      const nextSettings = bridge
        ? {
            ...settings,
            tlsSource: 'imported',
            certPath: '',
            keyPath: '',
          }
        : {
            ...settings,
            mode: 'https',
            host: loopbackHosts.has(settings.host) ? '0.0.0.0' : settings.host,
            origin: originCheck.origin,
            tlsSource: 'imported',
            certPath: '',
            keyPath: '',
          };
      await saveSettings(nextSettings);
      return ok({ status: await status(), caCertPath: generated.caCertPath });
    });

    post('/configure', async (input) => {
      if (bridge) {
        return fail(
          'running',
          '请先停止服务再修改监听配置；更换证书可直接使用下方「更换证书」。',
          'Stop the service before changing listener settings. Use Replace certificate for live TLS updates.',
        );
      }
      const mode = input?.mode === 'https' ? 'https' : 'http';
      const host =
        typeof input?.host === 'string' && input.host.trim()
          ? input.host.trim()
          : mode === 'http'
            ? '127.0.0.1'
            : '0.0.0.0';
      const port = input?.port;
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        return fail(
          'invalid_port',
          '端口必须是 0 到 65535 的整数，0 表示由系统自动分配。',
          'Port must be an integer between 0 and 65535 (0 for automatic assignment).',
        );
      }
      const originCheck = validateOrigin(mode, host, input?.origin);
      if (originCheck.error) return originCheck.error;

      let next = {
        mode,
        host,
        port,
        origin: originCheck.origin,
        tlsSource: settings.tlsSource,
        certPath: settings.certPath,
        keyPath: settings.keyPath,
      };

      if (mode === 'https') {
        let resolvedTls;
        try {
          resolvedTls = await resolveIncomingTls(input, originCheck.origin, settings);
        } catch (error) {
          return tlsErrorResponse(error);
        }
        if (resolvedTls.writeImported) {
          await writePrivateAtomic(tlsDir, 'cert.pem', resolvedTls.cert);
          await writePrivateAtomic(tlsDir, 'key.pem', resolvedTls.key);
        }
        next = {
          ...next,
          tlsSource: resolvedTls.source,
          certPath: resolvedTls.certPath,
          keyPath: resolvedTls.keyPath,
        };
      }

      await saveSettings(next);
      return ok({ status: await status() });
    });

    post('/tls', async (input) => {
      const targetOrigin =
        settings.mode === 'https'
          ? settings.origin
          : typeof input?.origin === 'string'
            ? input.origin.trim()
            : '';
      if (!targetOrigin) {
        return fail(
          'origin_required',
          '请先设置 HTTPS 外部访问地址，再导入或更换证书。',
          'Set an HTTPS public origin before importing or replacing a certificate.',
        );
      }
      let resolvedTls;
      try {
        resolvedTls = await resolveIncomingTls(input, targetOrigin, settings);
      } catch (error) {
        return tlsErrorResponse(error);
      }
      if (resolvedTls.writeImported) {
        await writePrivateAtomic(tlsDir, 'cert.pem', resolvedTls.cert);
        await writePrivateAtomic(tlsDir, 'key.pem', resolvedTls.key);
      }
      if (bridge && settings.mode === 'https') {
        try {
          bridge.updateTls({ cert: resolvedTls.cert, key: resolvedTls.key });
        } catch (error) {
          return tlsErrorResponse(error);
        }
      }
      await saveSettings({
        ...settings,
        tlsSource: resolvedTls.source,
        certPath: resolvedTls.certPath,
        keyPath: resolvedTls.keyPath,
      });
      return ok({ status: await status() });
    });

    post('/start', async () => {
      if (!bridge) {
        let tls;
        if (settings.mode === 'https') {
          try {
            tls = await readTlsFor(settings);
          } catch (error) {
            return tlsErrorResponse(error);
          }
        }
        try {
          const connection = await readFreshConnection();
          bridge = await startBridge({
            ...options,
            connection,
            host: settings.host,
            port: settings.port,
            origin: settings.origin || undefined,
            tls,
          });
        } catch (cause) {
          if (cause?.code === 'EADDRINUSE') {
            return fail(
              'port_in_use',
              `端口 ${settings.port} 已被占用，请更换端口或设为 0 自动分配。`,
              `Port ${settings.port} is already in use. Choose another port or set 0 for automatic assignment.`,
            );
          }
          if (cause?.code === 'EADDRNOTAVAIL' || cause?.code === 'EACCES') {
            return fail(
              'bind_failed',
              `无法绑定监听地址 ${settings.host}:${settings.port}（${cause.code}）。`,
              `Cannot bind ${settings.host}:${settings.port} (${cause.code}).`,
            );
          }
          if (
            [
              'invalid_certificate',
              'invalid_private_key',
              'tls_key_mismatch',
              'tls_expired',
              'tls_host_mismatch',
            ].includes(cause?.code)
          ) {
            return tlsErrorResponse(cause);
          }
          return fail(
            'start_failed',
            '无法启动网页访问服务，请检查监听配置和本机 Runtime 状态。',
            'Could not start Web access. Check listener settings and local Runtime status.',
          );
        }
      }
      return ok({ status: await status() });
    });

    post('/stop', async () => {
      await stop();
      return ok({ status: await status() });
    });

    post('/access-key', async (input) => {
      const provided =
        typeof input?.key === 'string' && input.key.length > 0 ? input.key : undefined;
      try {
        const result = bridge
          ? await bridge.manage({ action: 'key', key: provided })
          : { key: await sessionStore(options.directory).rotate(provided) };
        return ok({ key: result.key, status: await status() });
      } catch {
        return fail(
          'weak_key',
          'Key 需至少 24 个可打印 ASCII 字符，包含至少 3 类字符且不能使用弱口令或重复模式（留空可随机生成）。',
          'Key must be at least 24 ASCII characters with 3+ character classes and no weak patterns (leave empty to generate one).',
        );
      }
    });

    post('/invite', async () => {
      if (!bridge) {
        return fail(
          'not_running',
          '请先启动网页访问服务，再生成短时二维码或链接。',
          'Start Web access before generating a short-lived QR code or link.',
        );
      }
      const invite = await bridge.manage({ action: 'invite' });
      const qr = await QRCode.toDataURL(invite.url, { width: 224, margin: 2 });
      return ok({ ...invite, qr, status: await status() });
    });

    post('/revoke', async (input) => {
      const id = typeof input?.id === 'string' ? input.id : '';
      if (!id) {
        return fail('invalid_request', '缺少设备 ID。', 'Missing device ID.');
      }
      const result = bridge
        ? await bridge.manage({ action: 'revoke', id })
        : { revoked: sessionStore(options.directory).revoke(id) };
      return ok({ revoked: result.revoked, status: await status() });
    });

    post('/unblock', async (input) => {
      const ip = typeof input?.ip === 'string' ? input.ip.trim() : '';
      if (!ip) {
        return fail('invalid_request', '缺少异常设备 IP。', 'Missing blocked IP address.');
      }
      const result = bridge
        ? await bridge.manage({ action: 'unblock', ip })
        : { unblocked: sessionStore(options.directory).unblock(ip) };
      return ok({ unblocked: result.unblocked, status: await status() });
    });

    return { stop: () => serialize(stop) };
  },
};
