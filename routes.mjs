const segment = '[A-Za-z0-9_.:-]{1,160}';
const routes = {
  GET: [
    'me(?:/reply-style)?',
    'agents',
    'background-budget',
    'computer-use/apps',
    'pets',
    'model-usage(?:/prompt-settings|/prompts/' + segment + ')?',
    'model-configurations',
    'model-providers(?:/' + segment + '/models)?',
    'runtime-profiles(?:/' + segment + '/(?:models|sidechat-permission))?',
    'harness-installations(?:/' + segment + '(?:/status)?)?',
    'decision-settings(?:/providers)?',
    'outputs/(?:settings|review-models)',
    'plugins(?:/catalog|/ui)?',
    'goals(?:/' + segment + '(?:/(?:tasks|progress|conversation|edit-draft))?)?',
    'tasks(?:/' + segment + ')?',
    'goals-tasks/version',
    'goal-updates',
    'schedules',
    'delivery',
    'events(?:/' + segment + '(?:/request)?|/batches/' + segment + ')?',
    'connections(?:/catalog|/' + segment + '/settings)?',
    'authorization/' + segment,
    'channel-applications',
    'chat/(?:sidechats|history-sources|history-sessions|skills|references)',
    'chat/skills/' + segment,
    'chat/memory/(?:agent|user)',
    'chat/memory-documents(?:/(?:' + segment + '|similar|generation-config))?',
    'chat/conversations(?:/' + segment + '(?:/runs/' + segment + ')?)?',
    'conversations/' + segment + '/artifacts/' + segment + '/preview',
  ],
  POST: [
    'agents(?:/' + segment + '/name)?',
    'me/reply-style',
    'background-budget',
    'chat/sidechats',
    'chat/history-sessions/(?:create|resume)',
    'chat/conversations(?:/' +
      segment +
      '(?:/(?:messages|steer|card-response|interrupt|reconcile|runtime|approvals|user-input))?)?',
    'goals(?:/' + segment + '/(?:rules|state|conversation|attention))?',
    'tasks/' + segment + '/(?:complete|confirm|state)',
    'decision-settings(?:/test|/ollama-models)?',
    'outputs/settings',
    'model-usage/(?:operations|prompt-settings)',
    'model-configurations(?:/' + segment + '/delete)?',
  ],
};
const allow = new Map(
  Object.entries(routes).map(([verb, paths]) => [
    verb,
    new RegExp('^/v1/(?:' + paths.join('|') + ')$'),
  ]),
);

export function productPath(method, path) {
  if (typeof path !== 'string' || path.length > 4096 || /[\\#\u0000-\u001f\u007f]/.test(path))
    return false;
  const pathname = path.split('?')[0];
  return (
    !pathname.split('/').some((part) => part === '.' || part === '..') &&
    (allow.get(method)?.test(pathname) ?? false)
  );
}

export function runtimeClient(config) {
  const url = new URL(config.url);
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.href !== url.origin + '/' ||
    typeof config.token !== 'string' ||
    config.token.length < 16 ||
    !/^[A-Za-z0-9_.:-]{1,160}$/.test(config.agentId ?? 'default')
  )
    throw new Error('Expected a loopback Runtime connection descriptor');
  return {
    socket: new URL('/v1/sync', url).href.replace('http:', 'ws:'),
    token: config.token,
    agentId: config.agentId ?? 'default',
    async json(method, path, body, agentId = config.agentId ?? 'default') {
      const res = await fetch(new URL(path, url), {
        method,
        redirect: 'error',
        headers: {
          authorization: 'Bearer ' + config.token,
          'x-agent-id': agentId,
          'content-type': 'application/json',
        },
        ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
        signal: AbortSignal.timeout(method === 'POST' ? 120_000 : 15_000),
      });
      return { status: res.status, body: await res.json() };
    },
  };
}
