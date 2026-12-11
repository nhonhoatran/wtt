import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const directory = path.resolve(import.meta.dirname, '../apps/mobile/dist');
const origin = new URL(process.env.EXPO_PUBLIC_SITE_URL ?? '');
if (origin.protocol !== 'https:' || origin.username || origin.password
  || origin.pathname !== '/' || origin.search || origin.hash)
  throw new Error('Mobile export verification requires EXPO_PUBLIC_SITE_URL to be an HTTPS origin');
const secretKeys = ['AUTH_SECRET', 'PUBLIC_AUTH_SECRET', 'REVALIDATE_SECRET', 'SSR_INTERNAL_SECRET',
  'IP_HASH_SALT', 'DATABASE_URL', 'S3_SECRET_ACCESS_KEY'];
const secrets = secretKeys.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []);
let files = 0, webOrigin = false;
async function scan(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) await scan(file);
    else if (entry.isFile()) {
      files++;
      const body = await readFile(file);
      for (const [key, value] of secrets) {
        if (body.includes(Buffer.from(value)) || body.includes(Buffer.from(value, 'utf16le')))
          throw new Error(`Server configuration ${key} found in mobile export: ${path.relative(directory, file)}`);
      }
      if (file.endsWith('.js') && file.includes(`${path.sep}web${path.sep}`) && body.includes(Buffer.from(origin.origin)))
        webOrigin = true;
    }
  }
}
await scan(directory);
if (!webOrigin) throw new Error('Expected HTTPS origin is absent from the exported mobile web bundle');
console.log(JSON.stringify({ status: 'pass', files, configuredOrigin: origin.origin, serverValuesAbsent: secretKeys }));
