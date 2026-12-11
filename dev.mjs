import { readBridgeOptions } from './configuration.mjs';
import { startBridge } from './server.mjs';

const configPath = process.argv[2];
if (!configPath || process.argv.length !== 3) {
  console.error(
    'Usage: pnpm --dir plugins/extensions/dev/self-host-web-access start <config.json>',
  );
  process.exit(1);
}

try {
  const bridge = await startBridge(await readBridgeOptions(configPath));
  console.log('Web access: ' + bridge.origin);
  console.log('Local admin: ' + bridge.adminPath);
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, async () => {
      if (stopping) return;
      stopping = true;
      await bridge.close();
    });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
