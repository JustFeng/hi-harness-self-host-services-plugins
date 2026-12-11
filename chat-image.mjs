import { constants } from 'node:fs';
import { lstat, open, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';

const limit = 20 * 1024 * 1024;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function imageType(bytes) {
  if (bytes.subarray(0, png.length).equals(png)) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))) return 'image/gif';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP')
    return 'image/webp';
}

export function localImagePath(path) {
  return (
    typeof path === 'string' &&
    path.length <= 8192 &&
    isAbsolute(path) &&
    !/^[\\/]{2}|[\u0000-\u001f\u007f]/.test(path)
  );
}

function isWithin(root, file) {
  const path = relative(root, file);
  return path && path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

export async function readChatImage(path, roots) {
  const target = await realpath(path);
  const directories = await Promise.all(
    roots.filter(localImagePath).map((root) => realpath(root).catch(() => null)),
  );
  if (!directories.some((root) => root && isWithin(root, target))) return null;

  const entry = await lstat(target);
  if (!entry.isFile() || entry.size > limit || entry.nlink !== 1) return null;
  const handle = await open(
    target,
    process.platform === 'win32'
      ? constants.O_RDONLY
      : constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const file = await handle.stat();
    const current = await stat(await realpath(target));
    if (
      !file.isFile() ||
      file.size > limit ||
      file.nlink !== 1 ||
      file.dev !== entry.dev ||
      file.ino !== entry.ino ||
      file.dev !== current.dev ||
      file.ino !== current.ino ||
      (await realpath(target)) !== target
    )
      return null;

    const bytes = Buffer.alloc(file.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const { bytesRead } = await handle.read(bytes, size, bytes.length - size, size);
      if (bytesRead === 0) break;
      size += bytesRead;
    }
    if (size !== file.size) return null;
    const content = bytes.subarray(0, size);
    const mime = imageType(content);
    return mime ? 'data:' + mime + ';base64,' + content.toString('base64') : null;
  } finally {
    await handle.close();
  }
}
