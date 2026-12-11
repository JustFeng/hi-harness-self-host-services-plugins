import { decrypt, encrypt, encoding, newIdentity, publicKey, purposes } from '../crypto.mjs';

let keys;
async function transportKeys() {
  if (!globalThis.isSecureContext || !globalThis.crypto?.subtle)
    throw new Error('接口层加密需要安全的浏览器连接');
  keys ??= Promise.all([
    fetch('/bridge/transport-key', { redirect: 'error', cache: 'no-store' }).then(
      async (response) => {
        if (!response.ok) throw new Error('无法读取主机传输公钥');
        return publicKey(await response.json());
      },
    ),
    newIdentity(),
  ]).catch((error) => {
    keys = undefined;
    throw error;
  });
  return keys;
}

function jsonPost(url, data) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'error',
  });
}

async function sealedOperation(operation, signal) {
  const [serverKey, client] = await transportKeys();
  const id = crypto.randomUUID();
  const wrapped = await encrypt(serverKey, purposes.request, {
    id,
    at: Date.now(),
    replyKey: client.publicJwk,
    operation,
  });
  const result = await fetch('/bridge/sealed', {
    method: 'POST',
    headers: { 'content-type': encoding },
    body: wrapped,
    redirect: 'error',
    signal,
  });
  if (!result.ok || result.headers.get('content-type') !== encoding) {
    // A server restart generates a new ephemeral key. Fetch it on the next explicit request.
    keys = undefined;
    throw new Error('加密请求失败，请重试');
  }
  const response = await decrypt(client.privateKey, purposes.response, await result.text());
  if (response.id !== id) throw new Error('加密响应与请求不匹配');
  return new Response(JSON.stringify(response.body), {
    status: response.status,
    headers: { 'content-type': 'application/json' },
  });
}

function encryptedSync(cursor, receiver) {
  const stream = crypto.randomUUID();
  const socket = new WebSocket(location.origin.replace(/^http/, 'ws') + '/bridge/sealed-sync');
  let sent = 0;
  let received = 0;
  let connected = false;
  let messages = Promise.resolve();
  let deliveries = Promise.resolve();
  let stopped = false;
  const fail = () => {
    if (stopped) return;
    keys = undefined;
    receiver.error(new Error('加密同步连接失败'));
    socket.close();
  };
  const deliver = (frame, first = false) => {
    deliveries = deliveries
      .then(async () => {
        const [serverKey, client] = await transportKeys();
        if (socket.readyState !== WebSocket.OPEN) return;
        const value = await encrypt(serverKey, purposes.syncRequest, {
          stream,
          number: sent++,
          ...(first ? { id: crypto.randomUUID(), at: Date.now(), replyKey: client.publicJwk } : {}),
          frame,
        });
        if (socket.readyState === WebSocket.OPEN) socket.send(value);
        if (first) connected = true;
      })
      .catch(fail);
  };
  socket.onopen = () => deliver({ type: 'auth', ...(cursor ? { cursor } : {}) }, true);
  socket.onmessage = ({ data }) => {
    messages = messages
      .then(async () => {
        const [, client] = await transportKeys();
        const result = await decrypt(client.privateKey, purposes.syncResponse, data);
        if (result.stream !== stream || result.number !== received++)
          throw new Error('Invalid order');
        if (!stopped) receiver.message(result.frame);
      })
      .catch(fail);
  };
  socket.onerror = fail;
  socket.onclose = () => {
    if (!stopped) receiver.close();
  };
  return {
    close() {
      stopped = true;
      socket.close();
    },
    ping() {
      if (connected) deliver({ type: 'ping' });
    },
  };
}

function initializeProduct(mode) {
  window.__hhWebAccess = {
    async request(path, options = {}) {
      let result;
      if (mode === 'sealed') {
        result = await sealedOperation(
          path === '/hh-account/logout'
            ? { type: 'logout' }
            : {
                type: 'request',
                method: options.method ?? 'GET',
                path,
                identity: new Headers(options.headers).get('x-hh-identity'),
                ...(options.body ? { body: JSON.parse(options.body) } : {}),
              },
          options.signal,
        );
      } else result = await fetch(path, options);
      if (path === '/hh-account/logout' && result.ok) {
        location.assign('/');
      } else if (result.status === 401) {
        const body = await result
          .clone()
          .json()
          .catch(() => null);
        if (body?.error === 'unauthenticated') location.assign('/');
      }
      return result;
    },
    ...(mode === 'sealed' ? { sync: encryptedSync } : {}),
  };
}

function initializeLogin(form) {
  const method = form.elements.namedItem('method');
  const transport = form.elements.namedItem('transport');
  const credential = document.getElementById('credential');
  const credentialField = document.getElementById('credential-field');
  const inviteBanner = document.getElementById('invite-banner');
  const connectBtn = document.getElementById('connect-btn');
  const advancedSummary = document.getElementById('advanced-summary');
  const message = document.getElementById('login-message');
  const label = document.getElementById('credential-label');
  const invite = new URLSearchParams(location.hash.slice(1)).get('invite');
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  transport.value = 'sealed';
  if (invite) {
    method.value = 'invite';
    credential.value = invite;
  }
  const standardOption = [...transport.options].find((opt) => opt.value === 'standard');
  if (location.protocol === 'http:' && standardOption) {
    standardOption.textContent = '标准模式（本机 HTTP）';
  }
  function updateUi() {
    const isInvite = method.value === 'invite';
    const isSealed = transport.value === 'sealed';
    const prefilledInvite = isInvite && Boolean(invite) && credential.value.trim() === invite;
    label.textContent = isInvite ? '分享凭据或完整链接' : '访问 Token';
    credential.placeholder = isInvite ? '粘贴分享链接或短时凭据' : '输入访问 Token';
    if (inviteBanner) inviteBanner.hidden = !prefilledInvite;
    if (credentialField) credentialField.hidden = prefilledInvite;
    if (connectBtn) connectBtn.textContent = isSealed ? '全加密连接' : '标准连接';
    if (advancedSummary) {
      advancedSummary.textContent =
        (isSealed ? '全加密' : '标准模式') + ' · ' + (isInvite ? '分享链接' : '访问 Token');
    }
  }
  method.addEventListener('change', () => {
    credential.value = method.value === 'invite' ? (invite ?? '') : '';
    updateUi();
  });
  transport.addEventListener('change', updateUi);
  updateUi();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    message.hidden = true;
    const raw = credential.value.trim();
    let value = raw;
    try {
      if (method.value === 'invite' && /^https?:\/\//i.test(raw)) {
        const link = new URL(raw);
        if (link.origin !== location.origin) throw new Error('此链接属于另一台设备');
        value = new URLSearchParams(link.hash.slice(1)).get('invite');
        if (!value) throw new Error('此链接没有访问凭据');
      }
      const input = {
        type: 'login',
        method: method.value,
        credential: value,
        name: form.elements.namedItem('deviceName').value,
      };
      const response =
        transport.value === 'sealed'
          ? await sealedOperation(input)
          : await jsonPost('/bridge/login', input);
      if (!response.ok) {
        const { error } = await response.json();
        const messages = {
          invalid_credential: '访问凭据无效、已使用或已过期',
          ip_blocked:
            '连续验证失败次数过多，当前设备已被临时限制，请在本机「异常登录设备」中移出黑名单或稍后再试',
          rate_limited: '尝试过于频繁，请稍后再试',
        };
        throw new Error(messages[error] ?? '暂时无法连接主机');
      }
      credential.value = '';
      location.assign('/app');
    } catch (error) {
      message.textContent = error.message;
      message.hidden = false;
      button.disabled = false;
    }
  });
}

const mode = document.querySelector('meta[name="hh-web-access-mode"]')?.content;
if (mode === 'standard' || mode === 'sealed') initializeProduct(mode);
else {
  const form = document.getElementById('bridge-login');
  if (form) initializeLogin(form);
}
