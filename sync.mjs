import { WebSocket, WebSocketServer } from 'ws';
import { decrypt, encrypt, publicKey, purposes } from './crypto.mjs';

export function attachSync(server, options) {
  const { getOrigin, getHost, session, store, upstream, identity, replay } = options;
  const sockets = new Map();
  const listener = new WebSocketServer({ noServer: true, maxPayload: 16_384 });
  const closeDevice = (id) => {
    for (const [socket, device] of sockets) if (device.id === id) socket.terminate();
  };

  server.on('upgrade', (request, socket, head) => {
    const path = request.url?.split('?')[0];
    if (
      !['/hh-sync', '/bridge/sealed-sync'].includes(path) ||
      request.headers.origin !== getOrigin() ||
      request.headers.host !== getHost()
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const device = session(request);
    const sealed = path === '/bridge/sealed-sync';
    if (!device || sealed !== (device.mode === 'sealed') || sockets.size >= 64) {
      socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      return;
    }
    listener.handleUpgrade(request, socket, head, (downstream) => {
      sockets.set(downstream, device);
      const revision = device.revision ?? device.id;
      bind(
        downstream,
        device,
        sealed,
        () => session(request) === device && (device.revision ?? device.id) === revision,
      );
    });
  });

  function bind(downstream, device, sealed, active) {
    let target;
    let key;
    let stream;
    let outgoing = 0;
    let incoming = 0;
    let expected = 0;
    let pendingInputs = Promise.resolve();
    let pendingOutputs = Promise.resolve();
    let outbox = 0;
    const timeout = setTimeout(() => downstream.terminate(), 5000);
    downstream.on('error', () => downstream.terminate());
    downstream.on('close', () => {
      clearTimeout(timeout);
      sockets.delete(downstream);
      target?.close();
    });
    downstream.on('message', (data, binary) => {
      if (binary || ++incoming > 8) return downstream.terminate();
      pendingInputs = pendingInputs
        .then(async () => {
          if (!active() || downstream.readyState !== WebSocket.OPEN) return downstream.terminate();
          store.seen(device);
          const decoded = sealed
            ? await decrypt(identity.privateKey, purposes.syncRequest, data.toString())
            : { frame: JSON.parse(data.toString()) };
          const frame = decoded.frame;
          if (!target) {
            if (
              frame?.type !== 'auth' ||
              Object.keys(frame).some((name) => !['type', 'cursor'].includes(name)) ||
              (frame.cursor !== undefined &&
                (typeof frame.cursor !== 'string' || frame.cursor.length > 240))
            )
              throw new Error('Invalid sync handshake');
            if (sealed) {
              replay(decoded);
              if (!/^[a-f0-9-]{36}$/.test(decoded.stream ?? '') || decoded.number !== 0)
                throw new Error('Invalid stream');
              stream = decoded.stream;
              key = await publicKey(decoded.replyKey);
            }
            clearTimeout(timeout);
            target = new WebSocket(upstream.socket, {
              maxPayload: 5 * 1024 * 1024,
              handshakeTimeout: 5000,
              followRedirects: false,
            });
            target.on('error', () => downstream.close(1011));
            target.on('close', () => downstream.close(1012));
            target.on('open', () => {
              if (!active() || downstream.readyState !== WebSocket.OPEN) return target.close();
              target.send(
                JSON.stringify({
                  type: 'auth',
                  token: upstream.token,
                  agentId: device.agentId ?? upstream.agentId,
                  mode: 'invalidate',
                  ...(frame.cursor ? { cursor: frame.cursor } : {}),
                }),
              );
            });
            target.on('message', (event) => {
              if (++outbox > 32 || downstream.bufferedAmount > 1_048_576)
                return downstream.terminate();
              pendingOutputs = pendingOutputs
                .then(async () => {
                  if (!active() || downstream.readyState !== WebSocket.OPEN)
                    return downstream.terminate();
                  const value = sealed
                    ? await encrypt(key, purposes.syncResponse, {
                        stream,
                        number: outgoing++,
                        frame: JSON.parse(event.toString()),
                      })
                    : event.toString();
                  if (downstream.readyState === WebSocket.OPEN) downstream.send(value);
                })
                .catch(() => downstream.terminate())
                .finally(() => outbox--);
            });
            return;
          }
          if (sealed && (decoded.stream !== stream || decoded.number !== ++expected))
            throw new Error('Invalid encrypted sync sequence');
          if (frame?.type !== 'ping' || Object.keys(frame).length !== 1)
            throw new Error('Invalid sync message');
          if (target.readyState === WebSocket.OPEN) target.send('{"type":"ping"}');
        })
        .catch(() => downstream.terminate())
        .finally(() => incoming--);
    });
  }
  return {
    closeDevice,
    online: (id) => [...sockets.values()].some((device) => device.id === id),
    closeSockets() {
      for (const socket of sockets.keys()) socket.terminate();
      listener.close();
    },
  };
}
