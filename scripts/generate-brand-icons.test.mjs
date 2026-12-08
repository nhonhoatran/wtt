import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { icoPngs, matchesCommitted, pngsToIco } from './generate-brand-icons.mjs';

const script = fileURLToPath(new URL('./generate-brand-icons.mjs', import.meta.url));

test('pngsToIco writes an ICONDIR, 16-byte entries and the payloads in order', () => {
  const pngs = [{ size: 16, data: Buffer.from('aaaa') }, { size: 32, data: Buffer.from('bbbbbb') }, { size: 48, data: Buffer.from('c') }];
  const ico = pngsToIco(pngs);
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  const first = 6 + 16 * 3;
  assert.deepEqual([ico[6], ico[7]], [16, 16]);
  assert.equal(ico.readUInt32LE(6 + 8), 4);
  assert.equal(ico.readUInt32LE(6 + 12), first);
  assert.equal(ico.readUInt32LE(6 + 16 + 12), first + 4);
  assert.equal(ico.readUInt32LE(6 + 32 + 12), first + 10);
  assert.equal(ico.length, first + 11);
  assert.deepEqual(icoPngs(ico).map(String), ['aaaa', 'bbbbbb', 'c']);
});

test('the committed favicon.ico holds 16, 32 and 48 px PNGs', () => {
  const ico = readFileSync(new URL('../apps/client/src/app/favicon.ico', import.meta.url));
  assert.deepEqual([0, 1, 2].map((i) => ico[6 + 16 * i]), [16, 32, 48]);
  for (const png of icoPngs(ico)) assert.equal(png.subarray(1, 4).toString(), 'PNG');
});

test('the committed PWA icons are 192, 512 and a 512 maskable PNG', () => {
  const sizes = { 'icon-192.png': 192, 'icon-512.png': 512, 'icon-maskable-512.png': 512 };
  for (const [name, size] of Object.entries(sizes)) {
    const png = readFileSync(new URL(`../apps/client/public/pwa/${name}`, import.meta.url));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [size, size]);
  }
});

test('--check passes on the committed files', () => {
  const run = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Brand icons are up to date/);
});

test('a different image is reported as drift', async () => {
  const svg = (a) => Buffer.from(a);
  assert.equal(await matchesCommitted('x.svg', svg('a'), svg('a')), true);
  assert.equal(await matchesCommitted('x.svg', svg('a'), svg('b')), false);
});

test('PNG drift: tiny rendering noise passes, a different image fails', async () => {
  const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp');
  const solid = (r, g, b) => sharp({ create: { width: 32, height: 32, channels: 4, background: { r, g, b, alpha: 1 } } }).png().toBuffer();
  const base = await solid(236, 30, 36);
  assert.equal(await matchesCommitted('x.png', await solid(240, 28, 40), base), true);
  assert.equal(await matchesCommitted('x.png', await solid(10, 40, 200), base), false);
  const bigger = await sharp({ create: { width: 48, height: 48, channels: 4, background: '#ec1e24' } }).png().toBuffer();
  assert.equal(await matchesCommitted('x.png', bigger, base), false);
});
