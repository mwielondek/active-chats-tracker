import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const dist = path.join(root, 'dist');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type);
  const size = Buffer.alloc(4), crc = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([size, name, data, crc]);
}
function segmentDistance(x, y, ax, ay, bx, by) {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
}
function iconPNG(size) {
  const data = Buffer.alloc(size * (size * 4 + 1));
  // The Web Store square icon uses a 96px drawing inside a 128px canvas.
  const padding = size === 128 ? 16 : size / 24;
  const scale = 22 / (size - 2 * padding);
  const segments = [[7, 6, 17, 6], [17, 6, 17, 15], [17, 15, 10, 15], [10, 15, 7, 18], [7, 18, 7, 6], [10, 10, 14, 10]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let opacity = 0, ink = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const px = 1 + (x - padding + (sx + .5) / 4) * scale;
      const py = 1 + (y - padding + (sy + .5) / 4) * scale;
      const qx = Math.abs(px - 12) - 6, qy = Math.abs(py - 12) - 6;
      if (Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) > 5) continue;
      opacity++;
      if (segments.some(args => segmentDistance(px, py, ...args) < .8)) ink++;
    }
    const at = y * (size * 4 + 1) + 1 + x * 4;
    const mix = opacity ? ink / opacity : 0;
    [73, 89, 68].forEach((value, channel) => { data[at + channel] = Math.round(value * (1 - mix) + [236, 241, 226][channel] * mix); });
    data[at + 3] = Math.round(opacity / 16 * 255);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(data)), chunk('IEND', Buffer.alloc(0))]);
}

export async function build() {
  const manifest = JSON.parse(await readFile(path.join(root, 'extension/manifest.json'), 'utf8'));
  if (manifest.manifest_version !== 3 || JSON.stringify(manifest.permissions) !== '["activeTab","storage"]' || manifest.host_permissions || manifest.content_scripts) throw new Error('Unexpected extension permissions.');
  await rm(dist, { recursive: true, force: true });
  await cp(path.join(root, 'extension'), dist, { recursive: true });
  // Preview-only code never ships in the installed extension.
  await rm(path.join(dist, 'preview-client.js'));
  await mkdir(path.join(dist, 'icons'), { recursive: true });
  for (const size of [16, 32, 48, 128]) await writeFile(path.join(dist, 'icons', `${size}.png`), iconPNG(size));
  console.log('Built Active Chats → dist/ (Manifest V3; activeTab + storage only)');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
