import { readdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
const directory = new URL('../dist/assets/', import.meta.url);
let original = 0, compressed = 0;
for (const name of await readdir(directory)) {
  if (!/\.(js|css)$/.test(name)) continue;
  const input = await readFile(new URL(name, directory));
  const gzip = gzipSync(input, { level: 9 });
  const brotli = brotliCompressSync(input, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } });
  await writeFile(new URL(`${name}.gz`, directory), gzip);
  await writeFile(new URL(`${name}.br`, directory), brotli);
  original += input.length; compressed += brotli.length;
}
console.log(`Precompressed assets: ${original} bytes → ${compressed} bytes (Brotli).`);
