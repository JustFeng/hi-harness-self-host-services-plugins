# @justfeng/hh-self-host-services

Self-host direct Web access bridge extension for [hi harness](https://github.com/hi-harness/hi-harness).

It lets you access your local hi harness Runtime Service from a browser on another device (laptop, tablet, or phone) over HTTPS with optional JWE application-layer encryption, short-lived QR/URL invites, built-in pure-Node X.509 certificate generation, and automatic DoS IP blacklisting — without routing traffic through a cloud Hub.

## Architecture

```mermaid
flowchart LR
  subgraph Client["Remote Browser (Phone / Tablet / Laptop)"]
    Login["Pre-login Shell\n(Key or Short-lived QR/URL\n+ HTTPS / HTTPS+JWE)"]
    WebUI["Desktop Web Renderer\n(@hh/client-sdk + __hhWebAccess hook)"]
  end

  subgraph Host["Local Host (macOS / Windows)"]
    subgraph Desktop["hi harness Desktop App"]
      SettingsUI["Settings Page (hhPlugin.ui)\nStart/Stop, Certs, QR, Devices, Blocklist"]
    end

    subgraph Runtime["hi harness Runtime Service"]
      Plugin["Self-host Services Extension\n(extension.mjs + server.mjs)"]
      Auth["Session Store & DoS Guard\n(scrypt, HttpOnly Cookie, JWE, IP Blacklist)"]
      Allowlist["Route Allowlist & Sync Proxy\n(routes.mjs, sync.mjs, chat-image.mjs)"]
      Gateway["Loopback Runtime Gateway\n(127.0.0.1 HTTP + WS)"]
    end
  end

  Login -->|"HTTPS / WSS\n(Optional JWE Envelope)"| Plugin
  WebUI -->|"HTTPS / WSS\n(Cookie + Optional JWE)"| Plugin
  SettingsUI -->|"Plugin HTTP Routes\n(/v1/plugins/self-host-services/http/*)"| Plugin
  Plugin --> Auth --> Allowlist -->|"Loopback HTTP / WS\n(Local Runtime Token)"| Gateway
```

## Implementation Overview

| Module | Responsibility |
| --- | --- |
| `extension.mjs` | `hhPlugin` extension lifecycle (`create` / `stop`) and Desktop Settings HTTP endpoints (`/status`, `/configure`, `/tls`, `/tls-generate`, `/ca-cert`, `/start`, `/stop`, `/access-key`, `/invite`, `/revoke`, `/unblock`). |
| `server.mjs` | Direct HTTP/HTTPS server, pre-login authentication endpoints, `HttpOnly` session cookie validation, optional JWE request/response sealing, static web asset serving, and `/hh-attachments/image` preview handler. |
| `crypto.mjs` | Browser/server JWE (`A256GCMKW` + `A256GCM` via `jose`) encryption and decryption helpers for application-layer payload protection inside HTTPS. |
| `sessions.mjs` | Device session store, async `scrypt` key verification, one-time invite token management, local admin socket/Named Pipe path helpers, and O(1) DoS IP blacklist (3 consecutive failures → 1h block; 5 consecutive failures → 24h block; manual unblock via UI). |
| `routes.mjs` | Explicit HTTP route allowlist (`GET`/`POST` product routes only) and loopback Runtime Gateway client. Local Runtime tokens never leave the host machine. |
| `sync.mjs` | WebSocket synchronization proxy (`/hh-sync`) supporting both standard WSS frames and JWE-sealed frames. |
| `chat-image.mjs` | Safe, path-validated browser chat image preview reader bridged to the local Runtime attachments directory. |
| `x509.mjs` | Pure-Node ASN.1 DER / X.509 certificate generator (local CA + SAN leaf certificate for LAN IP/hostname) — works identically on macOS and Windows with zero OpenSSL dependency. |
| `configuration.mjs` | Auto-discovers the installed Runtime `dataRoot` and per-scope `desktop-connection.json`, validates TLS PEM material (`<= 64 KB`, key match, validity, SAN match), and ranks LAN origins across macOS/Windows interfaces. |
| `ui/index.js`, `ui/style.css` | Desktop Settings page mounted via `hhPlugin.ui` (service start/stop, QR & share link, key reset, advanced TLS settings, connected devices, and blocked IP management). |
| `public/client.mjs` | Browser pre-login shell and `window.__hhWebAccess` transport adapter (bundled into `public/client.bundle.js` at build/pack time so runtime installs need no native `esbuild` binary). |

### Security Model

- **Zero Runtime Token Exposure**: The local Runtime Bearer token stays strictly inside the host plugin process. Browsers authenticate with an `HttpOnly` session cookie (and optional per-session JWE key).
- **Default Sealed Mode**: Browser sign-in defaults to HTTPS + JWE application-layer encryption while allowing manual Access Key or short-lived single-use QR/URL invites.
- **DoS Protection**: Failed login attempts are tracked per IP with fast O(1) `429 ip_blocked` rejection before expensive `scrypt` checks (3 failures → 1h, 5 failures → 24h) and manual unblock in the Desktop UI.
- **Strict Route Allowlist**: Only explicitly allowlisted product API paths and `/hh-sync` are bridged to loopback Runtime; native OS controls and plugin management routes are not exposed remotely.
- **Cross-platform Pure JS**: Ships pre-bundled client assets with no native addon binaries; supports macOS Unix sockets and Windows Named Pipes (`\\.\pipe\hh-web-access-*`).

## Installation

Install directly into hi harness via CLI or Main Chat:

```sh
hh install @justfeng/hh-self-host-services
```

Then open **Settings → Self-host services** in the hi harness desktop app to:
1. Generate a local HTTPS certificate (or import your own PEM certificate and key).
2. Start the listener and scan the short-lived QR code (or copy the share link) on another device.
3. Manage active devices, rotate the Access Key, or unblock anomalous IPs.

## Development & Packaging

Requires Node.js >= 22.

```sh
npm install
npm run build
npm test
```

To stage the built hi harness desktop web renderer before packing or publishing:

```sh
HH_WEB_ACCESS_BUILD_SOURCE=/path/to/hi-harness/apps/desktop/dist/web npm pack
```

For local development with a `hi-harness` checkout:

```sh
pnpm dev --local-plugin /path/to/hi-harness-self-host-services-plugins
```

## License

Apache-2.0
