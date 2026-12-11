import { createHash } from 'node:crypto';
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = dirname(fileURLToPath(import.meta.url));
const entry = join(root, 'public', 'client.mjs');
const outfile = join(root, 'public', 'client.bundle.js');

await build({
  entryPoints: [entry],
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'esm',
  outfile,
});

// Keep hhPlugin.ui.files SHA-256 digests synchronized with ui/ assets for npm installs.
const pkgPath = join(root, 'package.json');
const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
if (pkg.hhPlugin?.ui?.files) {
  for (const file of pkg.hhPlugin.ui.files) {
    const bytes = await readFile(join(root, 'ui', file.path));
    file.sha256 = createHash('sha256').update(bytes).digest('hex');
  }
  await writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
}

console.info('Built public/client.bundle.js and updated hhPlugin UI asset digests.');

if (process.argv.includes('--package')) {
  const assets = resolve(
    process.env.HH_WEB_ACCESS_BUILD_SOURCE ?? join(root, '../../../../apps/desktop/dist/web'),
  );
  const html = await readFile(join(assets, 'index.html'), 'utf8');
  const entry = html.match(/<script\b[^>]*\bsrc="(\.\/assets\/[^"]+\.js)"/)?.[1];
  if (!entry) throw new Error('Expected a built hi harness web renderer');
  await readFile(join(assets, entry));
  const files = await readdir(join(assets, 'assets'));
  let hasBridgeTransport = false;
  for (const file of files.filter((name) => name.endsWith('.js'))) {
    if ((await readFile(join(assets, 'assets', file), 'utf8')).includes('__hhWebAccess')) {
      hasBridgeTransport = true;
      break;
    }
  }
  if (!hasBridgeTransport) {
    throw new Error('Build the renderer from a hi harness revision with the web access transport');
  }
  const output = join(root, 'web');
  if (assets === output) throw new Error('Use the original built renderer as the asset source');
  await rm(output, { recursive: true, force: true });
  await cp(assets, output, {
    recursive: true,
    filter: (path) => !path.endsWith('.map'),
  });
  console.info('Staged the built web renderer for npm.');
}
