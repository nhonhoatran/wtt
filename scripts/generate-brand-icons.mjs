// Regenerates the committed VTTF icons from packages/ui-tokens/src/brand-mark.ts (built to dist first).
// `--check` compares instead of writing and exits 1 on drift. Needs `pnpm turbo run build --filter="./packages/*"`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const at = (relative) => fileURLToPath(new URL(relative, root));

/** ICO container holding PNG payloads; `pngs` are { size, data } with square sizes up to 255. */
export function pngsToIco(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size, entry); // width
    header.writeUInt8(size, entry + 1); // height
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((png) => png.data)]);
}

/** The PNG payloads of an ICO built by pngsToIco. */
export function icoPngs(ico) {
  return Array.from({ length: ico.readUInt16LE(4) }, (_, i) => {
    const entry = 6 + 16 * i;
    const length = ico.readUInt32LE(entry + 8);
    const offset = ico.readUInt32LE(entry + 12);
    return ico.subarray(offset, offset + length);
  });
}

async function sameImages(sharp, a, b) {
  const raw = async (buf) => (await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }));
  const [x, y] = await Promise.all([raw(a), raw(b)]);
  return x.info.width === y.info.width && x.info.height === y.info.height && x.data.equals(y.data);
}

/** SVG byte for byte; PNG and ICO by decoded pixels, because encoded bytes vary with the libvips build. */
export async function matchesCommitted(relative, fresh, committed) {
  if (relative.endsWith('.svg')) return committed.equals(fresh);
  const sharp = createRequire(new URL('apps/api/package.json', root))('sharp');
  if (relative.endsWith('.png')) return sameImages(sharp, committed, fresh);
  const [a, b] = [icoPngs(committed), icoPngs(fresh)];
  if (a.length !== b.length) return false;
  return (await Promise.all(a.map((png, i) => sameImages(sharp, png, b[i])))).every(Boolean);
}

/** Every generated file as a path (relative to the repo root) -> Buffer. */
export async function buildBrandIcons() {
  const { brandIconSvg } = await import(new URL('packages/ui-tokens/dist/brand-mark.js', root));
  const sharp = createRequire(new URL('apps/api/package.json', root))('sharp');
  const monogram = brandIconSvg('monogram');
  const png = (svg, size) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  const [small, medium, large, apple] = await Promise.all([
    png(brandIconSvg('compact'), 16),
    png(monogram, 32),
    png(monogram, 48),
    png(monogram, 180),
  ]);
  return {
    'apps/client/src/app/icon.svg': Buffer.from(monogram),
    'apps/admin/public/favicon.svg': Buffer.from(monogram),
    'apps/client/src/app/apple-icon.png': apple,
    'apps/client/src/app/favicon.ico': pngsToIco([{ size: 16, data: small }, { size: 32, data: medium }, { size: 48, data: large }]),
  };
}

async function main() {
  const check = process.argv.includes('--check');
  const files = await buildBrandIcons();
  const drifted = [];
  for (const [relative, data] of Object.entries(files)) {
    const target = at(relative);
    if (check) {
      if (!existsSync(target) || !(await matchesCommitted(relative, data, readFileSync(target)))) drifted.push(relative);
    } else {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data);
      console.log(`wrote ${relative} (${data.length} bytes)`);
    }
  }
  if (drifted.length > 0) {
    console.error(`Brand icons out of date, run: node scripts/generate-brand-icons.mjs\n  ${drifted.join('\n  ')}`);
    process.exit(1);
  }
  if (check) console.log('Brand icons are up to date');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
