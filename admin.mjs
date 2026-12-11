import { createConnection } from 'node:net';
import QRCode from 'qrcode';
import { adminSocketPath } from './sessions.mjs';

async function readStdinText() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const [directory, action, argument] = process.argv.slice(2);
if (!directory || !['key', 'invite', 'list', 'revoke', 'unblock'].includes(action)) {
  console.error(
    'Usage: admin <data-directory> key [--stdin] | invite [--qr] | list | revoke <id> | unblock <ip>',
  );
  process.exit(1);
}
const command = { action };
if (action === 'key' && argument === '--stdin')
  command.key = (await readStdinText()).replace(/\r?\n$/, '');
if (action === 'revoke') command.id = argument;
if (action === 'unblock') command.ip = argument;
const socket = createConnection(adminSocketPath(directory));
socket.setEncoding('utf8');
let data = '';
socket.on('connect', () => socket.write(JSON.stringify(command) + '\n'));
socket.on('data', (value) => {
  data += value;
});
socket.on('error', (error) => {
  console.error(error.code);
  process.exitCode = 1;
});
socket.on('end', async () => {
  const result = JSON.parse(data);
  if (result.error) {
    console.error(result.error);
    process.exitCode = 1;
    return;
  }
  if (action === 'invite' && argument === '--qr') {
    console.log(await QRCode.toString(result.url, { type: 'terminal', small: true }));
    console.log(result.url);
  } else console.log(JSON.stringify(result, null, 2));
});
