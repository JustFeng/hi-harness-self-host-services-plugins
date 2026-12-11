const SVG_NS = 'http://www.w3.org/2000/svg';

// Iconfont-style crisp 1024x1024 vector paths (offline-safe inside desktop WebView CSP).
const ICON_PATHS = {
  power:
    'M512 128a38.4 38.4 0 0 1 38.4 38.4v281.6a38.4 38.4 0 0 1-76.8 0V166.4A38.4 38.4 0 0 1 512 128zm195.84 115.2a38.4 38.4 0 0 1 53.76-5.12A358.4 358.4 0 1 1 262.4 238.08a38.4 38.4 0 1 1 48.64 59.52 281.6 281.6 0 1 0 401.92 0 38.4 38.4 0 0 1-5.12-54.4z',
  refresh:
    'M793.6 320a307.2 307.2 0 1 0 25.6 268.8 38.4 38.4 0 1 1 74.24 19.2A384 384 0 1 1 832 230.4V153.6a38.4 38.4 0 0 1 76.8 0v192a38.4 38.4 0 0 1-38.4 38.4h-192a38.4 38.4 0 0 1 0-76.8h115.2z',
  qr: 'M140.8 140.8h294.4v294.4H140.8V140.8zm76.8 76.8v140.8h140.8V217.6H217.6zm371.2-76.8h294.4v294.4H588.8V140.8zm76.8 76.8v140.8h140.8V217.6H665.6zM140.8 588.8h294.4v294.4H140.8V588.8zm76.8 76.8v140.8h140.8V665.6H217.6zm371.2-76.8h102.4v102.4H588.8V588.8zm192 0h102.4v102.4H780.8V588.8zm-96 96h102.4v102.4H684.8V684.8zm-96 96h102.4v102.4H588.8V780.8zm192 0h102.4v102.4H780.8V780.8z',
  link: 'M439.04 584.96a38.4 38.4 0 0 1 0-54.4l91.52-91.52a38.4 38.4 0 0 1 54.4 54.4l-91.52 91.52a38.4 38.4 0 0 1-54.4 0zm110.72 135.68-73.6 73.6a192 192 0 1 1-271.36-271.36l73.6-73.6a38.4 38.4 0 1 1 54.4 54.4l-73.6 73.6a115.2 115.2 0 1 0 162.56 162.56l73.6-73.6a38.4 38.4 0 1 1 54.4 54.4zm269.44-515.84a192 192 0 0 1 0 271.36l-73.6 73.6a38.4 38.4 0 1 1-54.4-54.4l73.6-73.6a115.2 115.2 0 1 0-162.56-162.56l-73.6 73.6a38.4 38.4 0 1 1-54.4-54.4l73.6-73.6a192 192 0 0 1 271.36 0z',
  key: 'M627.2 153.6a243.2 243.2 0 0 1 172.16 415.36 243.2 243.2 0 0 1-304.64 31.36L384 711.04v69.76a38.4 38.4 0 0 1-38.4 38.4h-76.8v51.2a38.4 38.4 0 0 1-38.4 38.4h-76.8a38.4 38.4 0 0 1-38.4-38.4V748.8a38.4 38.4 0 0 1 11.52-27.52l266.24-266.24A243.2 243.2 0 0 1 627.2 153.6zm0 76.8a166.4 166.4 0 1 0 0 332.8 166.4 166.4 0 0 0 0-332.8zm51.2 115.2a51.2 51.2 0 1 1 0 102.4 51.2 51.2 0 0 1 0-102.4z',
  copy: 'M345.6 140.8h460.8a76.8 76.8 0 0 1 76.8 76.8v460.8a76.8 76.8 0 0 1-76.8 76.8H345.6a76.8 76.8 0 0 1-76.8-76.8V217.6a76.8 76.8 0 0 1 76.8-76.8zm0 76.8v460.8h460.8V217.6H345.6zM217.6 345.6v460.8h460.8a38.4 38.4 0 0 1 0 76.8H217.6a76.8 76.8 0 0 1-76.8-76.8V345.6a38.4 38.4 0 0 1 76.8 0z',
  shield:
    'M512 102.4 857.6 240.64v245.76c0 207.36-139.52 384-345.6 435.2C305.92 870.4 166.4 693.76 166.4 486.4V240.64L512 102.4zm0 83.2-268.8 107.52v193.28c0 165.12 108.16 307.2 268.8 353.28 160.64-46.08 268.8-188.16 268.8-353.28V293.12L512 185.6z',
  shieldAlert:
    'M512 102.4 857.6 240.64v245.76c0 207.36-139.52 384-345.6 435.2C305.92 870.4 166.4 693.76 166.4 486.4V240.64L512 102.4zm0 83.2-268.8 107.52v193.28c0 165.12 108.16 307.2 268.8 353.28 160.64-46.08 268.8-188.16 268.8-353.28V293.12L512 185.6zM512 320a38.4 38.4 0 0 1 38.4 38.4v166.4a38.4 38.4 0 0 1-76.8 0V358.4A38.4 38.4 0 0 1 512 320zm0 307.2a44.8 44.8 0 1 1 0 89.6 44.8 44.8 0 0 1 0-89.6z',
  device:
    'M204.8 179.2h614.4a76.8 76.8 0 0 1 76.8 76.8v409.6a76.8 76.8 0 0 1-76.8 76.8H204.8a76.8 76.8 0 0 1-76.8-76.8V256a76.8 76.8 0 0 1 76.8-76.8zm0 76.8v409.6h614.4V256H204.8zm128 563.2h358.4a38.4 38.4 0 0 1 0 76.8H332.8a38.4 38.4 0 0 1 0-76.8z',
  sliders:
    'M192 268.8h166.4a102.4 102.4 0 0 1 192 0H832a38.4 38.4 0 0 1 0 76.8H550.4a102.4 102.4 0 0 1-192 0H192a38.4 38.4 0 0 1 0-76.8zm262.4 12.8a25.6 25.6 0 1 0 0 51.2 25.6 25.6 0 0 0 0-51.2zM192 473.6h409.6a102.4 102.4 0 0 1 192 0H832a38.4 38.4 0 0 1 0 76.8h-38.4a102.4 102.4 0 0 1-192 0H192a38.4 38.4 0 0 1 0-76.8zm505.6 12.8a25.6 25.6 0 1 0 0 51.2 25.6 25.6 0 0 0 0-51.2zM192 678.4h166.4a102.4 102.4 0 0 1 192 0H832a38.4 38.4 0 0 1 0 76.8H550.4a102.4 102.4 0 0 1-192 0H192a38.4 38.4 0 0 1 0-76.8zm262.4 12.8a25.6 25.6 0 1 0 0 51.2 25.6 25.6 0 0 0 0-51.2z',
  chevron:
    'M241.92 369.92a38.4 38.4 0 0 1 54.4 0L512 585.6l215.68-215.68a38.4 38.4 0 1 1 54.4 54.4l-243.2 243.2a38.4 38.4 0 0 1-54.4 0l-243.2-243.2a38.4 38.4 0 0 1 0-54.4z',
};

function icon(name, large = false) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1024 1024');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', large ? 'wab-icon-lg' : 'wab-icon');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('d', ICON_PATHS[name] ?? '');
  svg.append(path);
  return svg;
}

const strings = {
  'zh-CN': {
    serviceSection: '服务状态',
    refresh: '刷新',
    running: '运行中',
    stopped: '已停止',
    start: '启动服务',
    stop: '停止服务',
    starting: '启动中…',
    stopping: '停止中…',
    notStartedAddress: '启动服务后可生成二维码与分享链接',
    copy: '复制',
    copied: '已复制到剪贴板',
    copyFailed: '复制失败，请手动选中复制',
    modeTagHttp: 'HTTP 本机',
    modeTagHttps: 'HTTPS',
    quickSection: '快速连接',
    showQr: '显示二维码',
    hideQr: '收起二维码',
    shareLink: '分享链接',
    resetToken: '重置 Token',
    tokenConfigured: 'Token 已就绪',
    tokenNotConfigured: '未设 Token',
    tokenWarning: '此 Token 仅展示这一次；重置不会断开已授权设备。',
    tokenUpdated: '访问 Token 已重置',
    shareLinkCopied: '已复制一次性分享链接（5 分钟有效）',
    inviteNote: '一次性邀请 5 分钟有效，浏览器打开默认全加密直连。',
    inviteNeedsRunning: '请先启动服务后再生成二维码或分享链接。',
    inviteExpires: '有效期至',
    inviteCreated: '已生成一次性二维码与分享链接',
    devicesSection: '已授权设备',
    devicesEmpty: '暂无已授权设备',
    modeStandard: '标准模式',
    modeSealed: '全加密',
    online: '在线',
    offline: '离线',
    lastSeen: '最近访问',
    revoke: '撤销',
    revoked: '已撤销设备授权并断开连接',
    blockedSection: '异常登录设备',
    blockedEmpty: '防爆破保护中 · 暂无异常拦截设备（3 次失败拉黑 1 小时，5 次 24 小时）',
    blockedBadge: '已拉黑',
    blockedFailures: '连续失败',
    blockedTimes: '次',
    blockedUntil: '解除时间',
    blocked1h: '1 小时',
    blocked24h: '24 小时',
    unblock: '移出黑名单',
    unblocked: '已将该设备移出黑名单',
    advancedTitle: '高级设置',
    advancedDesc: '监听地址、端口、HTTPS 证书与自定义 Token',
    listenerSection: '监听与 HTTPS',
    listenerDesc: 'HTTP 仅限本机回环；跨设备请用 HTTPS，私钥仅保留在本机。',
    modeLabel: '监听模式',
    modeHttp: 'HTTP 本机回环',
    modeHttps: 'HTTPS 跨设备',
    hostLabel: '监听地址',
    portLabel: '端口（0 自动）',
    originLabel: '外部 HTTPS 地址',
    originPlaceholder: '例如 https://192.168.1.10 或 https://my-host.local',
    useLanOrigin: '填入局域网 IP',
    tlsMethodLabel: '证书方式',
    tlsAuto: '自动生成',
    tlsPaths: '本地路径',
    tlsImport: '导入 PEM',
    tlsAutoNote:
      '自动创建本机根证书（CA）并签发服务器证书；客户端信任根证书后，后续换证无需重新信任。',
    autoGenBtn: '自动生成 / 更换证书',
    copyCaBtn: '复制根证书',
    caPathLabel: '根证书路径',
    certPathLabel: '证书路径（PEM）',
    keyPathLabel: '私钥路径（PEM）',
    certPemLabel: '证书内容或文件（PEM）',
    keyPemLabel: '私钥内容或文件（PEM，保存后不回显）',
    saveListener: '保存监听配置',
    replaceTls: '应用 / 更换证书',
    runningConfigNote: '运行中不能修改监听模式、地址或端口；HTTPS 证书支持在线更换。',
    certSummaryTitle: '当前证书',
    certSubject: '主题',
    certSan: '备用名',
    certValidTo: '有效期至',
    certFingerprint: 'SHA-256',
    caFingerprint: '根证书指纹',
    listenerSaved: '监听配置已保存',
    tlsUpdated: '证书已验证并更新',
    tlsGenerated: '已自动生成并加载本机 HTTPS 证书',
    caCopied: '已复制根证书 PEM，可在手机或电脑导入信任',
    customTokenTitle: '自定义访问 Token',
    customTokenPlaceholder: '至少 24 位 ASCII 字符且含 3 类以上字符',
    customTokenAction: '应用自定义 Token',
    deviceIdLabel: '实例 ID',
    loadError: '无法读取外部访问服务状态，请确认插件已启用。',
    startedNotice: '外部访问服务已启动',
    stoppedNotice: '外部访问服务已停止',
  },
  en: {
    serviceSection: 'Service',
    refresh: 'Refresh',
    running: 'Running',
    stopped: 'Stopped',
    start: 'Start service',
    stop: 'Stop service',
    starting: 'Starting…',
    stopping: 'Stopping…',
    notStartedAddress: 'Start the service to share QR codes or links',
    copy: 'Copy',
    copied: 'Copied to clipboard',
    copyFailed: 'Copy failed; select and copy manually',
    modeTagHttp: 'HTTP local',
    modeTagHttps: 'HTTPS',
    quickSection: 'Quick access',
    showQr: 'Show QR',
    hideQr: 'Hide QR',
    shareLink: 'Share link',
    resetToken: 'Reset token',
    tokenConfigured: 'Token set',
    tokenNotConfigured: 'No token',
    tokenWarning: 'Shown once only. Resetting does not disconnect authorized devices.',
    tokenUpdated: 'Access token reset',
    shareLinkCopied: 'One-time share link copied (5 min)',
    inviteNote: 'Single-use invite valid for 5 minutes. Uses full encryption by default.',
    inviteNeedsRunning: 'Start the service first to generate a QR code or share link.',
    inviteExpires: 'Expires at',
    inviteCreated: 'One-time QR code and link generated',
    devicesSection: 'Authorized devices',
    devicesEmpty: 'No authorized devices yet',
    modeStandard: 'Standard',
    modeSealed: 'Full encryption',
    online: 'Online',
    offline: 'Offline',
    lastSeen: 'Last seen',
    revoke: 'Revoke',
    revoked: 'Device authorization revoked',
    blockedSection: 'Abnormal login devices',
    blockedEmpty: 'Brute-force guard active · No blocked IPs (3 fails → 1h, 5 fails → 24h)',
    blockedBadge: 'Blocked',
    blockedFailures: 'Failed:',
    blockedTimes: '',
    blockedUntil: 'Until',
    blocked1h: '1h',
    blocked24h: '24h',
    unblock: 'Unblock',
    unblocked: 'Device removed from blacklist',
    advancedTitle: 'Advanced settings',
    advancedDesc: 'Host, port, HTTPS certificates, and custom token',
    listenerSection: 'Listener & HTTPS',
    listenerDesc:
      'HTTP is loopback-only. Use HTTPS for other devices; private keys stay on this computer.',
    modeLabel: 'Listen mode',
    modeHttp: 'HTTP loopback',
    modeHttps: 'HTTPS cross-device',
    hostLabel: 'Listen host',
    portLabel: 'Port (0 auto)',
    originLabel: 'Public HTTPS origin',
    originPlaceholder: 'e.g. https://192.168.1.10 or https://my-host.local',
    useLanOrigin: 'Use LAN IP',
    tlsMethodLabel: 'Certificate',
    tlsAuto: 'Auto-generate',
    tlsPaths: 'File paths',
    tlsImport: 'Import PEM',
    tlsAutoNote:
      'Creates a local root CA and signs a server cert. Trust the CA once to keep trusting rotated certs.',
    autoGenBtn: 'Auto-generate / Rotate cert',
    copyCaBtn: 'Copy CA',
    caPathLabel: 'Root CA file',
    certPathLabel: 'Certificate path (PEM)',
    keyPathLabel: 'Private key path (PEM)',
    certPemLabel: 'Certificate PEM or file',
    keyPemLabel: 'Private key PEM or file (never echoed)',
    saveListener: 'Save listener settings',
    replaceTls: 'Apply / Replace cert',
    runningConfigNote:
      'Stop the service to change mode, host, or port. HTTPS certificates rotate live.',
    certSummaryTitle: 'Loaded certificate',
    certSubject: 'Subject',
    certSan: 'SAN',
    certValidTo: 'Valid until',
    certFingerprint: 'SHA-256',
    caFingerprint: 'Root CA SHA-256',
    listenerSaved: 'Listener settings saved',
    tlsUpdated: 'Certificate verified and updated',
    tlsGenerated: 'Local HTTPS certificate generated and loaded',
    caCopied: 'Root CA PEM copied to clipboard',
    customTokenTitle: 'Custom access token',
    customTokenPlaceholder: 'At least 24 ASCII characters with 3+ character classes',
    customTokenAction: 'Apply custom token',
    deviceIdLabel: 'Instance ID',
    loadError: 'Could not load Self-host services status.',
    startedNotice: 'Self-host services started',
    stoppedNotice: 'Self-host services stopped',
  },
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'className') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function')
      node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, String(value));
  }
  for (const child of children) {
    if (child !== undefined && child !== null && child !== false) node.append(child);
  }
  return node;
}

function formatTime(ms, locale) {
  if (!Number.isFinite(ms)) return '—';
  try {
    return new Date(ms).toLocaleString(locale);
  } catch {
    return new Date(ms).toISOString();
  }
}

async function copyText(text) {
  if (window.webkit?.messageHandlers?.hh) {
    try {
      await window.webkit.messageHandlers.hh.postMessage({ method: 'copyText', text });
      return true;
    } catch {
      /* Fall back to browser clipboard API. */
    }
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

export function mount(element, context) {
  const en = context.locale === 'en';
  const locale = en ? 'en' : 'zh-CN';
  const text = strings[locale];
  const root = element.attachShadow({ mode: 'open' });
  const style = el('link', {
    rel: 'stylesheet',
    href: new URL('./style.css', import.meta.url).href,
  });

  let state = null;
  let busy = false;
  let formInitialized = false;
  let formDirty = false;
  let selectedMode = 'http';
  let selectedTlsTab = 'auto';
  let latestKey = '';
  let latestInvite = null;
  let qrVisible = false;
  let lastDevicesSignature = '';
  let lastBlockedSignature = '';

  const banner = el('p', { className: 'wab-banner', role: 'status', hidden: true });

  function showMessage(message, tone = 'default') {
    banner.textContent = message;
    banner.className = tone === 'danger' ? 'wab-banner danger' : 'wab-banner';
    banner.hidden = !message;
    if (message && context.showFeedback) {
      context.showFeedback(element, message, tone);
    }
  }

  function apiError(response) {
    return (en ? response?.messageEn : response?.message) || response?.message || text.loadError;
  }

  async function call(method, path, body) {
    const result = await context.client.request(method, path, body);
    if (context.signal.aborted) return null;
    if (result && result.ok === false) {
      showMessage(apiError(result), 'danger');
      return result;
    }
    return result;
  }

  async function copyCaCertificate() {
    const result = await call('GET', '/ca-cert');
    if (!result || result.ok === false || !result.pem) return;
    try {
      await copyText(result.pem);
      showMessage(text.caCopied, 'default');
    } catch {
      showMessage(text.copyFailed, 'danger');
    }
  }

  // ===== 1. Hero Service Card (Primary) =====
  const heroBadge = el('span', { className: 'wab-hero-badge' }, icon('power', true));
  const statusPill = el('span', { className: 'wab-status-pill', text: text.stopped });
  const modeTag = el('span', { className: 'wab-tag', text: text.modeTagHttp });
  const toggleBtnLabel = el('span', { text: text.start });
  const toggleBtn = el(
    'button',
    { type: 'button', className: 'wab-btn primary' },
    icon('power'),
    toggleBtnLabel,
  );
  const refreshBtn = el(
    'button',
    {
      type: 'button',
      className: 'wab-btn icon-only',
      title: text.refresh,
      'aria-label': text.refresh,
      onClick: () => void loadStatus(false),
    },
    icon('refresh'),
  );
  const urlCode = el('span', { className: 'wab-code muted', text: text.notStartedAddress });
  const copyUrlBtn = el(
    'button',
    {
      type: 'button',
      className: 'wab-btn subtle',
      disabled: true,
      onClick: async () => {
        if (!state?.url) return;
        try {
          await copyText(state.url);
          showMessage(text.copied, 'default');
        } catch {
          showMessage(text.copyFailed, 'danger');
        }
      },
    },
    icon('copy'),
    el('span', { text: text.copy }),
  );
  const quickCopyCaBtn = el(
    'button',
    {
      type: 'button',
      className: 'wab-btn subtle',
      hidden: true,
      onClick: () => void runAction(copyCaCertificate),
    },
    icon('shield'),
    el('span', { text: text.copyCaBtn }),
  );

  const serviceSection = el(
    'section',
    { className: 'wab-section', 'aria-label': text.serviceSection },
    el(
      'div',
      { className: 'wab-group' },
      el(
        'div',
        { className: 'wab-row' },
        el(
          'div',
          { className: 'wab-hero-left' },
          heroBadge,
          el(
            'div',
            { className: 'wab-row-main' },
            el('div', { className: 'wab-status-group' }, statusPill, modeTag),
            urlCode,
          ),
        ),
        el('div', { className: 'wab-actions' }, refreshBtn, toggleBtn),
      ),
      el(
        'div',
        { className: 'wab-row', style: 'padding-top: 10px; padding-bottom: 10px;' },
        el('span', { className: 'wab-row-sub', text: text.inviteNote }),
        el('div', { className: 'wab-actions' }, quickCopyCaBtn, copyUrlBtn),
      ),
    ),
  );

  // ===== 2. Quick Actions (Show QR, Share link, Reset token) =====
  const showQrLabel = el('span', { text: text.showQr });
  const showQrBtn = el(
    'button',
    { type: 'button', className: 'wab-quick-btn primary' },
    icon('qr'),
    showQrLabel,
  );
  const shareLinkBtn = el(
    'button',
    { type: 'button', className: 'wab-quick-btn' },
    icon('link'),
    el('span', { text: text.shareLink }),
  );
  const resetTokenBtn = el(
    'button',
    { type: 'button', className: 'wab-quick-btn' },
    icon('key'),
    el('span', { text: text.resetToken }),
  );
  const tokenStatusTag = el('span', { className: 'wab-tag', text: text.tokenNotConfigured });
  const quickHint = el('span', { className: 'wab-row-sub', text: text.inviteNeedsRunning });

  const qrImage = el('img', { className: 'wab-qr', alt: text.showQr });
  const inviteUrlCode = el('span', { className: 'wab-code' });
  const inviteExpiryText = el('span', { className: 'wab-row-sub' });
  const copyInviteBtn = el(
    'button',
    {
      type: 'button',
      className: 'wab-btn subtle',
      onClick: async () => {
        if (!latestInvite?.url) return;
        try {
          await copyText(latestInvite.url);
          showMessage(text.copied, 'default');
        } catch {
          showMessage(text.copyFailed, 'danger');
        }
      },
    },
    icon('copy'),
    el('span', { text: text.copy }),
  );
  const invitePanel = el(
    'div',
    { className: 'wab-invite-panel', hidden: true },
    qrImage,
    el(
      'div',
      { className: 'wab-invite-meta' },
      el('div', { className: 'wab-address-bar' }, inviteUrlCode, copyInviteBtn),
      inviteExpiryText,
    ),
  );

  const keyRevealCode = el('span', { className: 'wab-code' });
  const copyKeyBtn = el(
    'button',
    {
      type: 'button',
      className: 'wab-btn subtle',
      onClick: async () => {
        if (!latestKey) return;
        try {
          await copyText(latestKey);
          showMessage(text.copied, 'default');
        } catch {
          showMessage(text.copyFailed, 'danger');
        }
      },
    },
    icon('copy'),
    el('span', { text: text.copy }),
  );
  const keySecretBox = el(
    'div',
    { className: 'wab-block', style: 'padding: 0;', hidden: true },
    el('div', { className: 'wab-address-bar' }, keyRevealCode, copyKeyBtn),
    el('span', { className: 'wab-row-sub', text: text.tokenWarning }),
  );

  const quickSection = el(
    'section',
    { className: 'wab-section', 'aria-label': text.quickSection },
    el(
      'div',
      { className: 'wab-section-head' },
      el('h3', { className: 'wab-section-title', text: text.quickSection }),
      tokenStatusTag,
    ),
    el(
      'div',
      { className: 'wab-group' },
      el(
        'div',
        { className: 'wab-block' },
        el('div', { className: 'wab-quick-grid' }, showQrBtn, shareLinkBtn, resetTokenBtn),
        quickHint,
        invitePanel,
        keySecretBox,
      ),
    ),
  );

  // ===== 3. Devices & Abnormal Login Guard =====
  const devicesCountTag = el('span', { className: 'wab-tag', text: '0' });
  const deviceList = el('ul', { className: 'wab-devices' });
  const devicesEmpty = el(
    'div',
    { className: 'wab-empty' },
    icon('device'),
    el('span', { text: text.devicesEmpty }),
  );
  const devicesSection = el(
    'section',
    { className: 'wab-section', 'aria-label': text.devicesSection },
    el(
      'div',
      { className: 'wab-section-head' },
      el('h3', { className: 'wab-section-title', text: text.devicesSection }),
      devicesCountTag,
    ),
    el('div', { className: 'wab-group' }, devicesEmpty, deviceList),
  );

  const blockedCountTag = el('span', { className: 'wab-tag', text: '0' });
  const blockedList = el('ul', { className: 'wab-devices' });
  const blockedEmpty = el(
    'div',
    { className: 'wab-empty' },
    icon('shield'),
    el('span', { text: text.blockedEmpty }),
  );
  const blockedSection = el(
    'section',
    { className: 'wab-section', 'aria-label': text.blockedSection },
    el(
      'div',
      { className: 'wab-section-head' },
      el('h3', { className: 'wab-section-title', text: text.blockedSection }),
      blockedCountTag,
    ),
    el('div', { className: 'wab-group' }, blockedEmpty, blockedList),
  );

  // ===== 4. Advanced Settings (Collapsed by Default) =====
  const advancedSummaryTag = el('span', { className: 'wab-tag', text: 'HTTP · 127.0.0.1:0' });
  const modeHttpBtn = el('button', {
    type: 'button',
    className: 'wab-seg-btn',
    text: text.modeHttp,
    'aria-pressed': 'true',
  });
  const modeHttpsBtn = el('button', {
    type: 'button',
    className: 'wab-seg-btn',
    text: text.modeHttps,
    'aria-pressed': 'false',
  });
  const modeGroup = el(
    'div',
    { className: 'wab-segmented', role: 'group', 'aria-label': text.modeLabel },
    modeHttpBtn,
    modeHttpsBtn,
  );

  const hostInput = el('input', {
    className: 'wab-input',
    id: 'wab-host',
    type: 'text',
    value: '127.0.0.1',
    spellcheck: false,
  });
  const portInput = el('input', {
    className: 'wab-input',
    id: 'wab-port',
    type: 'text',
    inputMode: 'numeric',
    value: '0',
    spellcheck: false,
  });
  const originInput = el('input', {
    className: 'wab-input',
    id: 'wab-origin',
    type: 'text',
    placeholder: text.originPlaceholder,
    spellcheck: false,
  });
  const useLanBtn = el('button', {
    type: 'button',
    className: 'wab-btn subtle',
    text: text.useLanOrigin,
    onClick: () => {
      if (!state?.suggestedOrigin) return;
      originInput.value = state.suggestedOrigin;
      formDirty = true;
    },
  });

  const tlsAutoBtn = el('button', {
    type: 'button',
    className: 'wab-seg-btn',
    text: text.tlsAuto,
    'aria-pressed': 'true',
  });
  const tlsPathsBtn = el('button', {
    type: 'button',
    className: 'wab-seg-btn',
    text: text.tlsPaths,
    'aria-pressed': 'false',
  });
  const tlsImportBtn = el('button', {
    type: 'button',
    className: 'wab-seg-btn',
    text: text.tlsImport,
    'aria-pressed': 'false',
  });
  const tlsSourceGroup = el(
    'div',
    { className: 'wab-segmented', role: 'group', 'aria-label': text.tlsMethodLabel },
    tlsAutoBtn,
    tlsPathsBtn,
    tlsImportBtn,
  );

  const autoGenBtn = el(
    'button',
    { type: 'button', className: 'wab-btn primary' },
    icon('shield'),
    el('span', { text: text.autoGenBtn }),
  );
  const copyCaBtn = el(
    'button',
    {
      type: 'button',
      className: 'wab-btn',
      hidden: true,
      onClick: () => void runAction(copyCaCertificate),
    },
    icon('copy'),
    el('span', { text: text.copyCaBtn }),
  );
  const caPathText = el('span', { className: 'wab-code', text: '' });
  const caPathRow = el(
    'div',
    { className: 'wab-address-bar', hidden: true },
    el('span', { className: 'wab-row-sub', text: text.caPathLabel }),
    caPathText,
  );
  const autoTlsBox = el(
    'div',
    { className: 'wab-block', style: 'padding: 0;' },
    el('span', { className: 'wab-row-sub', text: text.tlsAutoNote }),
    el('div', { className: 'wab-actions' }, autoGenBtn, copyCaBtn),
    caPathRow,
  );

  const certPathInput = el('input', {
    className: 'wab-input',
    id: 'wab-cert-path',
    type: 'text',
    placeholder: '/path/to/cert.pem',
    spellcheck: false,
  });
  const keyPathInput = el('input', {
    className: 'wab-input',
    id: 'wab-key-path',
    type: 'text',
    placeholder: '/path/to/key.pem',
    spellcheck: false,
  });
  const pathsBox = el(
    'div',
    { className: 'wab-grid', hidden: true },
    el(
      'label',
      { className: 'wab-field' },
      el('span', { text: text.certPathLabel }),
      certPathInput,
    ),
    el('label', { className: 'wab-field' }, el('span', { text: text.keyPathLabel }), keyPathInput),
  );

  const certPemInput = el('textarea', {
    className: 'wab-textarea',
    id: 'wab-cert-pem',
    placeholder: '-----BEGIN CERTIFICATE-----',
    spellcheck: false,
  });
  const keyPemInput = el('textarea', {
    className: 'wab-textarea',
    id: 'wab-key-pem',
    placeholder: '-----BEGIN PRIVATE KEY-----',
    spellcheck: false,
  });
  async function readPemFile(fileInput, target) {
    const file = fileInput.files?.[0];
    if (!file) return;
    target.value = await file.text();
    formDirty = true;
  }
  const certFileInput = el('input', {
    className: 'wab-file-input',
    type: 'file',
    accept: '.pem,.crt,.cer,.txt',
    onChange: () => void readPemFile(certFileInput, certPemInput),
  });
  const keyFileInput = el('input', {
    className: 'wab-file-input',
    type: 'file',
    accept: '.pem,.key,.txt',
    onChange: () => void readPemFile(keyFileInput, keyPemInput),
  });
  const importBox = el(
    'div',
    { className: 'wab-block', style: 'padding: 0;', hidden: true },
    el(
      'label',
      { className: 'wab-field' },
      el('span', { text: text.certPemLabel }),
      certFileInput,
      certPemInput,
    ),
    el(
      'label',
      { className: 'wab-field' },
      el('span', { text: text.keyPemLabel }),
      keyFileInput,
      keyPemInput,
    ),
  );

  const certSubject = el('dd');
  const certSan = el('dd');
  const certValidTo = el('dd');
  const certFingerprint = el('dd', { className: 'wab-code' });
  const caFingerprintDt = el('dt', { text: text.caFingerprint, hidden: true });
  const caFingerprintDd = el('dd', { className: 'wab-code', hidden: true });
  const certSummary = el(
    'div',
    { className: 'wab-cert-card', hidden: true },
    el('span', { className: 'wab-row-label', text: text.certSummaryTitle }),
    el(
      'dl',
      { className: 'wab-meta' },
      el('dt', { text: text.certSubject }),
      certSubject,
      el('dt', { text: text.certSan }),
      certSan,
      el('dt', { text: text.certValidTo }),
      certValidTo,
      el('dt', { text: text.certFingerprint }),
      certFingerprint,
      caFingerprintDt,
      caFingerprintDd,
    ),
  );

  const httpsBlock = el(
    'div',
    { className: 'wab-block', hidden: true },
    el(
      'label',
      { className: 'wab-field' },
      el('div', { className: 'wab-field-head' }, el('span', { text: text.originLabel }), useLanBtn),
      originInput,
    ),
    el(
      'div',
      { className: 'wab-field' },
      el('span', { text: text.tlsMethodLabel }),
      tlsSourceGroup,
    ),
    autoTlsBox,
    pathsBox,
    importBox,
    certSummary,
  );

  const saveListenerBtn = el('button', {
    type: 'submit',
    className: 'wab-btn primary',
    text: text.saveListener,
  });
  const replaceTlsBtn = el('button', {
    type: 'button',
    className: 'wab-btn',
    text: text.replaceTls,
    hidden: true,
  });
  const runningConfigNote = el('span', {
    className: 'wab-row-sub',
    text: text.runningConfigNote,
    hidden: true,
  });

  function syncTlsVisibility() {
    const isHttps = selectedMode === 'https';
    modeHttpBtn.setAttribute('aria-pressed', String(!isHttps));
    modeHttpsBtn.setAttribute('aria-pressed', String(isHttps));
    httpsBlock.hidden = !isHttps;

    tlsAutoBtn.setAttribute('aria-pressed', String(selectedTlsTab === 'auto'));
    tlsPathsBtn.setAttribute('aria-pressed', String(selectedTlsTab === 'paths'));
    tlsImportBtn.setAttribute('aria-pressed', String(selectedTlsTab === 'import'));

    autoTlsBox.hidden = selectedTlsTab !== 'auto';
    pathsBox.hidden = selectedTlsTab !== 'paths';
    importBox.hidden = selectedTlsTab !== 'import';
    replaceTlsBtn.hidden = !isHttps || selectedTlsTab === 'auto';
  }

  modeHttpBtn.addEventListener('click', () => {
    if (modeHttpBtn.disabled) return;
    selectedMode = 'http';
    formDirty = true;
    if (hostInput.value === '0.0.0.0' || hostInput.value === '::') hostInput.value = '127.0.0.1';
    syncTlsVisibility();
  });
  modeHttpsBtn.addEventListener('click', () => {
    if (modeHttpsBtn.disabled) return;
    selectedMode = 'https';
    formDirty = true;
    if (hostInput.value === '127.0.0.1') hostInput.value = '0.0.0.0';
    if (!originInput.value.trim() && state?.suggestedOrigin) {
      originInput.value = state.suggestedOrigin;
    }
    syncTlsVisibility();
  });
  for (const [btn, tab] of [
    [tlsAutoBtn, 'auto'],
    [tlsPathsBtn, 'paths'],
    [tlsImportBtn, 'import'],
  ]) {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      selectedTlsTab = tab;
      formDirty = true;
      syncTlsVisibility();
    });
  }
  for (const field of [hostInput, portInput, originInput, certPathInput, keyPathInput]) {
    field.addEventListener('input', () => {
      formDirty = true;
    });
  }

  const listenerForm = el(
    'form',
    { className: 'wab-section', 'aria-label': text.listenerSection },
    el(
      'div',
      { className: 'wab-section-head' },
      el(
        'div',
        {},
        el('h3', { className: 'wab-section-title', text: text.listenerSection }),
        el('p', { className: 'wab-section-desc', text: text.listenerDesc }),
      ),
    ),
    el(
      'div',
      { className: 'wab-group' },
      el(
        'div',
        { className: 'wab-row' },
        el('span', { className: 'wab-row-label', text: text.modeLabel }),
        modeGroup,
      ),
      el(
        'div',
        { className: 'wab-block' },
        el(
          'div',
          { className: 'wab-grid' },
          el('label', { className: 'wab-field' }, el('span', { text: text.hostLabel }), hostInput),
          el('label', { className: 'wab-field' }, el('span', { text: text.portLabel }), portInput),
        ),
      ),
      httpsBlock,
      el(
        'div',
        { className: 'wab-block' },
        runningConfigNote,
        el('div', { className: 'wab-actions' }, saveListenerBtn, replaceTlsBtn),
      ),
    ),
  );

  const keyInput = el('input', {
    className: 'wab-input wab-masked-token',
    id: 'wab-custom-key',
    name: 'accessToken',
    type: 'text',
    placeholder: text.customTokenPlaceholder,
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    spellcheck: false,
    'data-lpignore': 'true',
    'data-1p-ignore': 'true',
    'data-form-type': 'other',
  });
  const customKeyBtn = el('button', {
    type: 'submit',
    className: 'wab-btn',
    text: text.customTokenAction,
  });
  const deviceIdValue = el('span', { className: 'wab-code', text: '—' });

  const customTokenForm = el(
    'form',
    { className: 'wab-group', 'aria-label': text.customTokenTitle },
    el(
      'div',
      { className: 'wab-block' },
      el(
        'label',
        { className: 'wab-field' },
        el('span', { text: text.customTokenTitle }),
        keyInput,
      ),
      el('div', { className: 'wab-actions' }, customKeyBtn),
    ),
    el(
      'div',
      { className: 'wab-row' },
      el('span', { className: 'wab-row-sub', text: text.deviceIdLabel }),
      deviceIdValue,
    ),
  );

  const advancedDetails = el(
    'details',
    { className: 'wab-advanced' },
    el(
      'summary',
      { className: 'wab-advanced-summary' },
      el(
        'div',
        { className: 'wab-advanced-left' },
        icon('sliders'),
        el(
          'div',
          { className: 'wab-row-main' },
          el('span', { className: 'wab-row-label', text: text.advancedTitle }),
          el('span', { className: 'wab-row-sub', text: text.advancedDesc }),
        ),
      ),
      el(
        'div',
        { className: 'wab-actions' },
        advancedSummaryTag,
        el('span', { className: 'wab-advanced-chevron' }, icon('chevron')),
      ),
    ),
    el('div', { className: 'wab-advanced-body' }, listenerForm, customTokenForm),
  );

  function render(syncForm = false) {
    if (!state) return;
    const running = Boolean(state.running);
    const isHttps = state.settings?.mode === 'https' || Boolean(state.tls);
    heroBadge.className = running ? 'wab-hero-badge active' : 'wab-hero-badge';
    statusPill.textContent = running ? text.running : text.stopped;
    statusPill.className = running ? 'wab-status-pill active' : 'wab-status-pill';
    modeTag.textContent = isHttps ? text.modeTagHttps : text.modeTagHttp;
    toggleBtnLabel.textContent = running ? text.stop : text.start;
    toggleBtn.className = running ? 'wab-btn danger' : 'wab-btn primary';
    toggleBtn.disabled = busy;
    refreshBtn.disabled = busy;

    urlCode.textContent = state.url || text.notStartedAddress;
    urlCode.className = state.url ? 'wab-code' : 'wab-code muted';
    copyUrlBtn.disabled = !state.url;
    quickCopyCaBtn.hidden = !(isHttps && state.caInfo);
    quickCopyCaBtn.disabled = busy;
    deviceIdValue.textContent = state.deviceId || '—';

    const hostLabel = state.settings?.host ?? state.host ?? '127.0.0.1';
    const portLabel = state.settings?.port ?? state.port ?? 0;
    advancedSummaryTag.textContent = `${isHttps ? 'HTTPS' : 'HTTP'} · ${hostLabel}:${portLabel}`;

    if ((syncForm || !formInitialized) && state.settings) {
      formInitialized = true;
      formDirty = false;
      selectedMode = state.settings.mode === 'https' ? 'https' : 'http';
      hostInput.value = state.settings.host ?? '127.0.0.1';
      portInput.value = String(state.settings.port ?? 0);
      originInput.value = state.settings.origin ?? '';
      if (
        state.settings.tlsSource === 'paths' &&
        (state.settings.certPath || state.settings.keyPath)
      ) {
        selectedTlsTab = 'paths';
      } else if (state.caInfo) {
        selectedTlsTab = 'auto';
      } else if (state.settings.tlsSource === 'imported') {
        selectedTlsTab = 'import';
      } else {
        selectedTlsTab = 'auto';
      }
      certPathInput.value = state.settings.certPath ?? '';
      keyPathInput.value = state.settings.keyPath ?? '';
      syncTlsVisibility();
    }

    modeHttpBtn.disabled = busy || running;
    modeHttpsBtn.disabled = busy || running;
    tlsAutoBtn.disabled = busy;
    tlsPathsBtn.disabled = busy;
    tlsImportBtn.disabled = busy;
    hostInput.disabled = busy || running;
    portInput.disabled = busy || running;
    originInput.disabled = busy || running;
    useLanBtn.disabled = busy || running || !state.suggestedOrigin;
    saveListenerBtn.disabled = busy || running;
    runningConfigNote.hidden = !running;
    replaceTlsBtn.disabled = busy;
    autoGenBtn.disabled = busy;

    copyCaBtn.hidden = !state.caInfo;
    copyCaBtn.disabled = busy;
    caPathRow.hidden = !state.caInfo?.path;
    if (state.caInfo?.path) caPathText.textContent = state.caInfo.path;

    if (state.certInfo) {
      certSummary.hidden = false;
      certSubject.textContent = state.certInfo.subject || '—';
      certSan.textContent = state.certInfo.san || '—';
      certValidTo.textContent = state.certInfo.validTo
        ? formatTime(Date.parse(state.certInfo.validTo), locale)
        : '—';
      certFingerprint.textContent = state.certInfo.fingerprint256 || '—';
      const hasCa = Boolean(state.caInfo?.fingerprint256);
      caFingerprintDt.hidden = !hasCa;
      caFingerprintDd.hidden = !hasCa;
      if (hasCa) caFingerprintDd.textContent = state.caInfo.fingerprint256;
    } else {
      certSummary.hidden = true;
    }

    tokenStatusTag.textContent = state.configured ? text.tokenConfigured : text.tokenNotConfigured;
    resetTokenBtn.disabled = busy;
    customKeyBtn.disabled = busy;

    showQrBtn.disabled = busy || !running;
    showQrLabel.textContent = qrVisible && latestInvite ? text.hideQr : text.showQr;
    shareLinkBtn.disabled = busy || !running;
    quickHint.hidden = running;
    if (!running) {
      latestInvite = null;
      qrVisible = false;
      invitePanel.hidden = true;
    } else {
      invitePanel.hidden = !(qrVisible && latestInvite);
    }

    const devices = Array.isArray(state.devices) ? state.devices : [];
    devicesCountTag.textContent = String(devices.length);
    devicesEmpty.hidden = devices.length > 0;
    const signature = JSON.stringify({ busy, devices });
    if (signature !== lastDevicesSignature) {
      lastDevicesSignature = signature;
      deviceList.replaceChildren();
      for (const device of devices) {
        const modeText = device.mode === 'sealed' ? text.modeSealed : text.modeStandard;
        const onlinePill = el('span', {
          className: device.online ? 'wab-status-pill active' : 'wab-status-pill',
          text: device.online ? text.online : text.offline,
        });
        const revokeBtn = el('button', {
          type: 'button',
          className: 'wab-btn danger subtle',
          text: text.revoke,
          disabled: busy,
          onClick: () => void runAction(() => revokeDevice(device.id)),
        });
        deviceList.append(
          el(
            'li',
            { className: 'wab-device' },
            el(
              'div',
              { className: 'wab-device-left' },
              el('span', { className: 'wab-device-icon' }, icon('device')),
              el(
                'div',
                { className: 'wab-device-info' },
                el(
                  'div',
                  { className: 'wab-device-head' },
                  el('span', { text: device.name }),
                  onlinePill,
                ),
                el('span', {
                  className: 'wab-row-sub',
                  text: `${modeText} · ${text.lastSeen} ${formatTime(device.seenAt, locale)}`,
                }),
              ),
            ),
            revokeBtn,
          ),
        );
      }
    }

    const blocked = Array.isArray(state.blocked) ? state.blocked : [];
    blockedEmpty.hidden = blocked.length > 0;
    blockedCountTag.textContent = String(blocked.length);
    blockedCountTag.className = blocked.length > 0 ? 'wab-tag danger' : 'wab-tag';
    const blockedSignature = JSON.stringify({ busy, blocked });
    if (blockedSignature !== lastBlockedSignature) {
      lastBlockedSignature = blockedSignature;
      blockedList.replaceChildren();
      for (const entry of blocked) {
        const label = entry.lastDeviceName ? `${entry.ip} (${entry.lastDeviceName})` : entry.ip;
        const durationLabel = entry.durationHours >= 24 ? text.blocked24h : text.blocked1h;
        const failText = en
          ? `${text.blockedFailures} ${entry.failures}`
          : `${text.blockedFailures} ${entry.failures} ${text.blockedTimes}`;
        const unblockBtn = el('button', {
          type: 'button',
          className: 'wab-btn subtle',
          text: text.unblock,
          disabled: busy,
          onClick: () => void runAction(() => unblockIp(entry.ip)),
        });
        blockedList.append(
          el(
            'li',
            { className: 'wab-device' },
            el(
              'div',
              { className: 'wab-device-left' },
              el('span', { className: 'wab-device-icon danger' }, icon('shieldAlert')),
              el(
                'div',
                { className: 'wab-device-info' },
                el(
                  'div',
                  { className: 'wab-device-head' },
                  el('span', { className: 'wab-code', text: label }),
                  el('span', { className: 'wab-status-pill danger', text: text.blockedBadge }),
                ),
                el('span', {
                  className: 'wab-row-sub',
                  text: `${failText} · ${durationLabel} · ${text.blockedUntil} ${formatTime(entry.blockedUntil, locale)}`,
                }),
              ),
            ),
            unblockBtn,
          ),
        );
      }
    }
  }

  async function runAction(fn) {
    if (busy || context.signal.aborted) return;
    busy = true;
    render(false);
    try {
      await fn();
    } catch {
      if (!context.signal.aborted) showMessage(text.loadError, 'danger');
    } finally {
      busy = false;
      if (!context.signal.aborted) render(false);
    }
  }

  async function loadStatus(silent = false) {
    try {
      const result = await call('GET', '/status');
      if (!result || result.ok === false) return;
      state = result.status;
      render(!formDirty);
    } catch {
      if (!silent && !context.signal.aborted) showMessage(text.loadError, 'danger');
    }
  }

  toggleBtn.addEventListener(
    'click',
    () =>
      void runAction(async () => {
        const starting = !state?.running;
        toggleBtnLabel.textContent = starting ? text.starting : text.stopping;
        const result = await call('POST', starting ? '/start' : '/stop', {});
        if (!result || result.ok === false) return;
        state = result.status;
        showMessage(starting ? text.startedNotice : text.stoppedNotice, 'default');
        render(!formDirty);
      }),
  );

  showQrBtn.addEventListener('click', () => {
    if (qrVisible && latestInvite) {
      qrVisible = false;
      render(false);
      return;
    }
    void runAction(async () => {
      const result = await call('POST', '/invite', {});
      if (!result || result.ok === false) return;
      state = result.status;
      latestInvite = { url: result.url, expiresAt: result.expiresAt, qr: result.qr };
      qrImage.src = result.qr;
      inviteUrlCode.textContent = result.url;
      inviteExpiryText.textContent = `${text.inviteExpires}: ${formatTime(result.expiresAt, locale)}`;
      qrVisible = true;
      showMessage(text.inviteCreated, 'default');
      render(false);
    });
  });

  shareLinkBtn.addEventListener(
    'click',
    () =>
      void runAction(async () => {
        const result = await call('POST', '/invite', {});
        if (!result || result.ok === false) return;
        state = result.status;
        latestInvite = { url: result.url, expiresAt: result.expiresAt, qr: result.qr };
        qrImage.src = result.qr;
        inviteUrlCode.textContent = result.url;
        inviteExpiryText.textContent = `${text.inviteExpires}: ${formatTime(result.expiresAt, locale)}`;
        try {
          await copyText(result.url);
          showMessage(text.shareLinkCopied, 'default');
        } catch {
          qrVisible = true;
          showMessage(text.copyFailed, 'danger');
        }
        render(false);
      }),
  );

  async function applyAccessKey(customKey) {
    const result = await call('POST', '/access-key', customKey ? { key: customKey } : {});
    if (!result || result.ok === false) return;
    state = result.status;
    latestKey = result.key || '';
    keyInput.value = '';
    keyRevealCode.textContent = latestKey;
    keySecretBox.hidden = !latestKey;
    showMessage(text.tokenUpdated, 'default');
    render(false);
  }

  resetTokenBtn.addEventListener('click', () => void runAction(() => applyAccessKey(undefined)));

  customTokenForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void runAction(() => applyAccessKey(keyInput.value));
  });

  autoGenBtn.addEventListener(
    'click',
    () =>
      void runAction(async () => {
        const result = await call('POST', '/tls-generate', {
          origin: originInput.value.trim(),
        });
        if (!result || result.ok === false) return;
        state = result.status;
        showMessage(text.tlsGenerated, 'default');
        render(true);
      }),
  );

  listenerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void runAction(async () => {
      const rawPort = portInput.value.trim();
      const parsedPort = rawPort === '' ? NaN : Number(rawPort);
      const tlsSource = selectedTlsTab === 'paths' ? 'paths' : 'imported';
      const payload = {
        mode: selectedMode,
        host: hostInput.value.trim(),
        port: parsedPort,
        origin: originInput.value.trim(),
        tlsSource,
        certPath: certPathInput.value.trim(),
        keyPath: keyPathInput.value.trim(),
        ...(selectedTlsTab === 'import'
          ? { certPem: certPemInput.value, keyPem: keyPemInput.value }
          : {}),
      };
      const result = await call('POST', '/configure', payload);
      if (!result || result.ok === false) return;
      state = result.status;
      certPemInput.value = '';
      keyPemInput.value = '';
      certFileInput.value = '';
      keyFileInput.value = '';
      showMessage(text.listenerSaved, 'default');
      render(true);
    });
  });

  replaceTlsBtn.addEventListener(
    'click',
    () =>
      void runAction(async () => {
        const tlsSource = selectedTlsTab === 'paths' ? 'paths' : 'imported';
        const payload = {
          origin: originInput.value.trim(),
          tlsSource,
          certPath: certPathInput.value.trim(),
          keyPath: keyPathInput.value.trim(),
          ...(selectedTlsTab === 'import'
            ? { certPem: certPemInput.value, keyPem: keyPemInput.value }
            : {}),
        };
        const result = await call('POST', '/tls', payload);
        if (!result || result.ok === false) return;
        state = result.status;
        certPemInput.value = '';
        keyPemInput.value = '';
        certFileInput.value = '';
        keyFileInput.value = '';
        showMessage(text.tlsUpdated, 'default');
        render(true);
      }),
  );

  async function revokeDevice(id) {
    const result = await call('POST', '/revoke', { id });
    if (!result || result.ok === false) return;
    state = result.status;
    showMessage(text.revoked, 'default');
    render(false);
  }

  async function unblockIp(ip) {
    const result = await call('POST', '/unblock', { ip });
    if (!result || result.ok === false) return;
    state = result.status;
    showMessage(text.unblocked, 'default');
    render(false);
  }

  const page = el(
    'div',
    { className: 'wab-page' },
    banner,
    serviceSection,
    quickSection,
    devicesSection,
    blockedSection,
    advancedDetails,
  );
  root.append(style, page);
  void loadStatus(false);
  const timer = setInterval(() => {
    if (!busy && !context.signal.aborted) void loadStatus(true);
  }, 8000);
  context.signal.addEventListener('abort', () => clearInterval(timer), { once: true });

  return {
    unmount() {
      clearInterval(timer);
      root.replaceChildren();
    },
  };
}
