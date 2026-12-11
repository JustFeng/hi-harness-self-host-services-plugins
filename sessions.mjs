import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const secret = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest('hex');
const sessionLifetime = 180 * 24 * 60 * 60 * 1000;
const inviteLifetime = 5 * 60 * 1000;
const maxDevices = 128;
const maxBlockedEntries = 512;
const failureWindowMs = 10 * 60 * 1000;
const shortBanMs = 60 * 60 * 1000;
const longBanMs = 24 * 60 * 60 * 1000;

export function adminSocketPath(directory, platform = process.platform) {
  if (platform === 'win32') {
    const id = createHash('sha256')
      .update(resolve(directory).toLowerCase())
      .digest('hex')
      .slice(0, 24);
    return `\\\\.\\pipe\\hh-web-access-${id}`;
  }
  return join(directory, 'admin.sock');
}

export function requirePrivateDirectory(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stat = lstatSync(directory);
  if (
    !stat.isDirectory() ||
    (process.platform !== 'win32' && (stat.uid !== process.getuid?.() || stat.mode & 0o077))
  )
    throw new Error('Set the bridge data directory permissions to 0700');
}

export function validAccessKey(value) {
  return (
    typeof value === 'string' &&
    /^[!-~]{24,128}$/.test(value) &&
    new Set(value).size >= 12 &&
    [/\d/, /[A-Z]/, /[a-z]/, /[^\da-z]/i].filter((rule) => rule.test(value)).length >= 3 &&
    !/(.{4,})\1\1/.test(value) &&
    !/password|12345678|abcdefgh|qwertyuiop/i.test(value)
  );
}

function normalizeIp(ip) {
  if (typeof ip !== 'string' || !ip.trim()) return 'unknown';
  return ip
    .trim()
    .replace(/^::ffff:/, '')
    .slice(0, 80);
}

export function sessionStore(directory, now = Date.now) {
  requirePrivateDirectory(directory);
  const path = join(directory, 'sessions.json');
  let state;
  let initialize = false;
  try {
    const stat = lstatSync(path);
    if (
      !stat.isFile() ||
      (process.platform !== 'win32' && (stat.uid !== process.getuid?.() || stat.mode & 0o077))
    )
      throw new Error('Invalid bridge state permissions');
    state = JSON.parse(readFileSync(path, 'utf8'));
    if (state.version !== 1 || !Array.isArray(state.devices))
      throw new Error('Invalid bridge state');
    if (!Array.isArray(state.blocked)) state.blocked = [];
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    state = { version: 1, deviceId: randomUUID(), key: null, devices: [], blocked: [] };
    initialize = true;
  }
  const invites = new Map();
  const attempts = new Map();
  let totalAttempts = 0;
  let minute = -1;

  // In-memory index of abnormal/blacklisted IPs for O(1) rejection before scrypt.
  const failuresByIp = new Map();
  for (const entry of state.blocked) {
    if (typeof entry?.ip === 'string' && Number.isFinite(entry.failures)) {
      failuresByIp.set(entry.ip, {
        ip: entry.ip,
        failures: entry.failures,
        lastAttemptAt: Number(entry.lastAttemptAt) || 0,
        blockedUntil: Number(entry.blockedUntil) || 0,
        lastDeviceName: typeof entry.lastDeviceName === 'string' ? entry.lastDeviceName : '',
      });
    }
  }

  function syncBlockedToState() {
    const current = now();
    for (const [ip, record] of failuresByIp) {
      const expiredLongAgo =
        record.blockedUntil <= current && current - record.lastAttemptAt > longBanMs;
      if (expiredLongAgo) failuresByIp.delete(ip);
    }
    while (failuresByIp.size > maxBlockedEntries) {
      const oldest = failuresByIp.keys().next().value;
      if (oldest === undefined) break;
      failuresByIp.delete(oldest);
    }
    state.blocked = [...failuresByIp.values()].filter(
      (record) => record.blockedUntil > current || record.failures >= 3,
    );
  }

  function save() {
    syncBlockedToState();
    const temp = join(directory, `sessions-${randomUUID()}.tmp`);
    writeFileSync(temp, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
    renameSync(temp, path);
  }

  if (initialize) save();

  function expireInvites() {
    for (const [id, expires] of invites) if (expires <= now()) invites.delete(id);
  }

  return {
    deviceId: state.deviceId,
    hasKey: () => !!state.key,
    async rotate(value) {
      value ??= secret();
      if (!validAccessKey(value)) throw new Error('Use a strong key of at least 24 characters');
      const salt = randomBytes(16).toString('hex');
      const derived = await scryptAsync(value, salt, 32);
      state.key = { salt, digest: Buffer.from(derived).toString('hex') };
      save();
      return value;
    },
    invite() {
      expireInvites();
      if (invites.size >= 32) throw new Error('Too many pending invitations');
      const value = secret();
      invites.set(digest(value), now() + inviteLifetime);
      return { value, expiresAt: now() + inviteLifetime };
    },
    isBlocked(rawIp) {
      const ip = normalizeIp(rawIp);
      const record = failuresByIp.get(ip);
      if (!record) return null;
      if (record.blockedUntil > now()) {
        return {
          ip: record.ip,
          failures: record.failures,
          blockedUntil: record.blockedUntil,
        };
      }
      return null;
    },
    recordFailure(rawIp, deviceName) {
      const ip = normalizeIp(rawIp);
      const current = now();
      const prev = failuresByIp.get(ip);
      const cleanName =
        typeof deviceName === 'string' && deviceName.trim() ? deviceName.trim().slice(0, 80) : '';
      let failures = 1;
      if (prev) {
        const withinEscalation =
          prev.failures >= 3
            ? current - Math.max(prev.lastAttemptAt, prev.blockedUntil) <= longBanMs
            : current - prev.lastAttemptAt <= failureWindowMs;
        failures = withinEscalation ? prev.failures + 1 : 1;
      }
      let blockedUntil = prev?.blockedUntil > current ? prev.blockedUntil : 0;
      if (failures >= 5) {
        blockedUntil = current + longBanMs;
      } else if (failures >= 3) {
        blockedUntil = current + shortBanMs;
      }
      const next = {
        ip,
        failures,
        lastAttemptAt: current,
        blockedUntil,
        lastDeviceName: cleanName || prev?.lastDeviceName || '',
      };
      // Refresh LRU insertion order.
      failuresByIp.delete(ip);
      failuresByIp.set(ip, next);
      if (blockedUntil > current || prev?.blockedUntil) {
        save();
      }
      return next;
    },
    clearFailure(rawIp) {
      const ip = normalizeIp(rawIp);
      const existed = failuresByIp.delete(ip);
      if (existed) save();
      return existed;
    },
    unblock(rawIp) {
      const ip = normalizeIp(rawIp);
      const existed = failuresByIp.delete(ip);
      if (existed) save();
      return existed;
    },
    blockedList() {
      const current = now();
      return [...failuresByIp.values()]
        .filter((record) => record.blockedUntil > current)
        .sort((a, b) => b.lastAttemptAt - a.lastAttemptAt)
        .map(({ ip, failures, lastAttemptAt, blockedUntil, lastDeviceName }) => ({
          ip,
          failures,
          lastAttemptAt,
          blockedUntil,
          lastDeviceName,
          durationHours: failures >= 5 ? 24 : 1,
        }));
    },
    attempt(rawIp) {
      const ip = normalizeIp(rawIp);
      const currentMinute = Math.floor(now() / 60_000);
      if (minute !== currentMinute) {
        attempts.clear();
        minute = currentMinute;
        totalAttempts = 0;
      }
      const count = (attempts.get(ip) ?? 0) + 1;
      if (count > 8 || totalAttempts >= 60) return false;
      attempts.set(ip, count);
      totalAttempts++;
      return true;
    },
    async login({ method, credential, name }, mode) {
      state.devices = state.devices.filter((device) => device.expiresAt > now());
      if (state.devices.length >= maxDevices) throw new Error('Too many authorized browsers');
      if (typeof credential !== 'string' || !credential.length || credential.length > 128) return;
      if (method === 'key') {
        if (!state.key) return;
        const derived = await scryptAsync(credential, state.key.salt, 32);
        if (!timingSafeEqual(Buffer.from(derived), Buffer.from(state.key.digest, 'hex'))) return;
      } else if (method === 'invite') {
        expireInvites();
        if (!invites.delete(digest(credential))) return;
      } else return;
      const token = secret();
      const device = {
        id: randomUUID(),
        hash: digest(token),
        mode,
        name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : 'Browser',
        seenAt: now(),
        expiresAt: now() + sessionLifetime,
      };
      state.devices.push(device);
      save();
      return { token, device };
    },
    session(token) {
      if (!token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return;
      const hash = digest(token);
      return state.devices.find((item) => item.hash === hash && item.expiresAt > now());
    },
    seen(device) {
      if (now() - device.seenAt < 30_000) return;
      device.seenAt = now();
      save();
    },
    selectAgent(device, agentId) {
      device.agentId = agentId;
      device.revision = randomUUID();
      save();
    },
    revoke(id) {
      const index = state.devices.findIndex((device) => device.id === id);
      if (index === -1) return false;
      state.devices.splice(index, 1);
      save();
      return true;
    },
    list() {
      return state.devices
        .filter((device) => device.expiresAt > now())
        .map(({ id, name, mode, seenAt, expiresAt }) => ({ id, name, mode, seenAt, expiresAt }));
    },
  };
}
