import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  X509Certificate,
} from 'node:crypto';
import { access, readFile, rename, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { requirePrivateDirectory } from './sessions.mjs';
import { generateLeafCertificate, generateLocalCa } from './x509.mjs';

let cachedClientBundle;

export function buildClientBundle() {
  const prebuilt = fileURLToPath(new URL('./public/client.bundle.js', import.meta.url));
  cachedClientBundle ??= readFile(prebuilt)
    .catch(async (error) => {
      if (error?.code !== 'ENOENT') throw error;
      const { build } = await import('esbuild');
      const { outputFiles } = await build({
        entryPoints: [fileURLToPath(new URL('./public/client.mjs', import.meta.url))],
        bundle: true,
        platform: 'browser',
        format: 'esm',
        write: false,
      });
      return outputFiles[0].contents;
    })
    .catch((error) => {
      cachedClientBundle = undefined;
      throw error;
    });
  return cachedClientBundle;
}

export function inspectTlsMaterial(certBuffer, keyBuffer, originValue) {
  let cert;
  try {
    cert = new X509Certificate(certBuffer);
  } catch {
    throw Object.assign(new Error('Invalid TLS certificate PEM'), { code: 'invalid_certificate' });
  }
  let privateKey;
  try {
    privateKey = createPrivateKey(keyBuffer);
  } catch {
    throw Object.assign(new Error('Invalid TLS private key PEM'), { code: 'invalid_private_key' });
  }
  const derivedPub = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const certPub = cert.publicKey.export({ type: 'spki', format: 'der' });
  if (!derivedPub.equals(certPub)) {
    throw Object.assign(new Error('TLS private key does not match certificate'), {
      code: 'tls_key_mismatch',
    });
  }
  const now = Date.now();
  if (Date.parse(cert.validFrom) > now || Date.parse(cert.validTo) <= now) {
    throw Object.assign(new Error('TLS certificate is expired or not yet valid'), {
      code: 'tls_expired',
    });
  }
  if (originValue) {
    let parsed;
    try {
      parsed = new URL(originValue);
    } catch {
      throw Object.assign(new Error('Invalid HTTPS origin'), { code: 'invalid_origin' });
    }
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
    const matching = isIP(hostname) ? cert.checkIP(hostname) : cert.checkHost(hostname);
    if (!matching) {
      throw Object.assign(new Error('TLS certificate does not match the configured origin host'), {
        code: 'tls_host_mismatch',
      });
    }
  }
  return {
    subject: cert.subject,
    issuer: cert.issuer,
    san: cert.subjectAltName ?? '',
    validFrom: cert.validFrom,
    validTo: cert.validTo,
    fingerprint256: cert.fingerprint256,
  };
}

export function detectLanOrigins() {
  const found = [];
  const interfaces = networkInterfaces();
  const names = Object.keys(interfaces).sort((a, b) => {
    const rank = (name) => {
      if (/^(?:en0|wi-fi|wlan|ethernet|以太网)$/i.test(name)) return 0;
      if (/^(?:en1|en\d+|eth\d+|wi-fi\s+\d+|ethernet\s+\d+|以太网\s+\d+)$/i.test(name)) return 1;
      if (/(?:vethernet|vmware|virtualbox|utun|docker|br-|tailscale|loopback|wsl)/i.test(name))
        return 4;
      return 2;
    };
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  for (const name of names) {
    for (const entry of interfaces[name] ?? []) {
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        found.push(`https://${entry.address}`);
      }
    }
  }
  return [...new Set(found)];
}

async function renameWithWindowsRetry(source, target) {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(source, target);
      return;
    } catch (error) {
      if (
        process.platform !== 'win32' ||
        attempt >= 8 ||
        !['EBUSY', 'EPERM', 'EACCES'].includes(error?.code ?? '')
      )
        throw error;
      await delay(150);
    }
  }
}

export async function writeFileAtomic(directory, filename, content, mode = 0o600) {
  requirePrivateDirectory(directory);
  const temp = join(directory, `${filename}.${randomUUID()}.tmp`);
  const target = join(directory, filename);
  await writeFile(temp, content, { mode, flag: 'wx' });
  await renameWithWindowsRetry(temp, target);
  return target;
}

export async function inspectCaCertificate(caCertPath) {
  try {
    const pem = await readFile(caCertPath);
    const cert = new X509Certificate(pem);
    return {
      path: caCertPath,
      subject: cert.subject,
      validFrom: cert.validFrom,
      validTo: cert.validTo,
      fingerprint256: cert.fingerprint256,
    };
  } catch {
    return null;
  }
}

export async function generateLocalTlsMaterial(tlsDir, originValue) {
  let parsed;
  try {
    parsed = new URL(originValue);
  } catch {
    throw Object.assign(new Error('Invalid HTTPS origin'), { code: 'invalid_origin' });
  }
  if (parsed.protocol !== 'https:' || parsed.href !== parsed.origin + '/') {
    throw Object.assign(new Error('Invalid HTTPS origin'), { code: 'invalid_origin' });
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!/^[A-Za-z0-9.:-]{1,253}$/.test(hostname)) {
    throw Object.assign(new Error('Invalid HTTPS hostname'), { code: 'invalid_origin' });
  }

  requirePrivateDirectory(tlsDir);
  const caCertPath = join(tlsDir, 'ca.crt');
  const caKeyPath = join(tlsDir, 'ca.key');

  let caCertPem;
  let caKeyPem;
  try {
    await Promise.all([access(caCertPath), access(caKeyPath)]);
    const [existingCertBuf, existingKeyBuf] = await Promise.all([
      readFile(caCertPath),
      readFile(caKeyPath),
    ]);
    const existingCa = new X509Certificate(existingCertBuf);
    const existingKey = createPrivateKey(existingKeyBuf);
    const derivedPub = createPublicKey(existingKey).export({ type: 'spki', format: 'der' });
    const caPub = existingCa.publicKey.export({ type: 'spki', format: 'der' });
    if (
      derivedPub.equals(caPub) &&
      Date.parse(existingCa.validTo) > Date.now() + 7 * 24 * 60 * 60 * 1000
    ) {
      caCertPem = existingCertBuf;
      caKeyPem = existingKeyBuf;
    }
  } catch {
    caCertPem = undefined;
    caKeyPem = undefined;
  }

  if (!caCertPem || !caKeyPem) {
    const generatedCa = generateLocalCa();
    caCertPem = generatedCa.certPem;
    caKeyPem = generatedCa.keyPem;
    await writeFileAtomic(tlsDir, 'ca.key', caKeyPem, 0o600);
    await writeFileAtomic(tlsDir, 'ca.crt', caCertPem, 0o600);
  }

  const sanEntries = [...new Set(['127.0.0.1', 'localhost', hostname])];
  const { certPem: certBuf, keyPem: keyBuf } = generateLeafCertificate({
    caCertPem,
    caKeyPem,
    commonName: hostname,
    sanEntries,
    validDays: 365,
  });

  const info = inspectTlsMaterial(certBuf, keyBuf, parsed.origin);
  await writeFileAtomic(tlsDir, 'cert.pem', certBuf, 0o600);
  await writeFileAtomic(tlsDir, 'key.pem', keyBuf, 0o600);
  return {
    cert: certBuf,
    key: keyBuf,
    info,
    caCertPath,
    caInfo: await inspectCaCertificate(caCertPath),
  };
}

async function exists(target) {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function installedDataRoot() {
  const packageRoot = dirname(fileURLToPath(import.meta.url));
  const scopeRoot = dirname(packageRoot);
  const modules = basename(scopeRoot).startsWith('@') ? dirname(scopeRoot) : scopeRoot;
  const installation = dirname(modules);
  const npm = dirname(installation);
  const plugins = dirname(npm);
  if (
    basename(modules) === 'node_modules' &&
    /^[a-f0-9-]{36}$/i.test(basename(installation)) &&
    basename(npm) === 'npm' &&
    basename(plugins) === 'plugins'
  )
    return dirname(plugins);
}

async function resolveWebAssetsDirectory(explicit) {
  if (explicit) return resolve(explicit);
  const bundled = fileURLToPath(new URL('./web', import.meta.url));
  if (await exists(join(bundled, 'index.html'))) return bundled;
  if (!installedDataRoot()) {
    return fileURLToPath(new URL('../../../../apps/desktop/dist/web', import.meta.url));
  }
  throw new Error('The installed Self-host services package is missing its web assets');
}

function nativeIdentity(request) {
  const { scope, principalId } = request ?? {};
  if (!scope || typeof principalId !== 'string' || !principalId) {
    throw new Error('Self-host services requires a local Runtime identity');
  }
  const scopeKey = JSON.stringify([scope.tenantId, scope.accountId, scope.agentId]);
  return createHash('sha256')
    .update(JSON.stringify([scopeKey, principalId]))
    .digest('hex');
}

export async function readBridgeOptions(configPath) {
  const config = JSON.parse(await readFile(configPath, 'utf8'));
  if (
    typeof config.connectionFile !== 'string' ||
    typeof config.dataDirectory !== 'string' ||
    (config.port !== undefined &&
      (!Number.isInteger(config.port) || config.port < 0 || config.port > 65535))
  )
    throw new Error('Set connectionFile, dataDirectory, and an optional valid port');

  const connection = JSON.parse(await readFile(config.connectionFile, 'utf8'));
  const tls = config.tls && {
    cert: await readFile(config.tls.cert),
    key: await readFile(config.tls.key),
  };
  return {
    connectionFile: resolve(config.connectionFile),
    connection,
    tls,
    tlsPaths: config.tls
      ? { cert: resolve(config.tls.cert), key: resolve(config.tls.key) }
      : undefined,
    origin: config.origin,
    host: config.host,
    port: config.port,
    owner: config.owner ?? connection.scope,
    assets: await resolveWebAssetsDirectory(config.assets),
    directory: resolve(config.dataDirectory),
    client: await buildClientBundle(),
  };
}

export async function resolveRuntimeOptions(request) {
  const dataRoot = installedDataRoot();
  if (dataRoot) {
    const identity = nativeIdentity(request);
    return {
      connectionFile: join(dataRoot, 'native', identity, 'desktop-connection.json'),
      owner: request.scope,
      adminSocket: false,
      host: '127.0.0.1',
      port: 0,
      assets: await resolveWebAssetsDirectory(),
      directory: join(dataRoot, 'web-access-bridge', identity),
      client: await buildClientBundle(),
    };
  }
  return readDevLauncherOptions();
}

export async function readDevLauncherOptions() {
  const configPath = process.env.HH_DEV_WEB_ACCESS_CONFIG;
  if (configPath) return readBridgeOptions(configPath);
  const connectionFile = process.env.HH_DEV_CONNECTION_FILE;
  const dataRoot = process.env.HH_DEV_DATA_ROOT;
  if (!connectionFile || !dataRoot) throw new Error('Run through the hi harness plugin installer');
  const resolvedConnection = resolve(connectionFile);
  const connection = JSON.parse(await readFile(resolvedConnection, 'utf8'));
  return {
    connectionFile: resolvedConnection,
    connection,
    owner: connection.scope,
    host: '127.0.0.1',
    port: 0,
    assets: await resolveWebAssetsDirectory(),
    directory: join(resolve(dataRoot), 'web-access-bridge'),
    client: await buildClientBundle(),
  };
}
