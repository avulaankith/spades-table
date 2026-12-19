import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveStatic } from "./staticServer.js";

test("production HTTP serves assets and handles missing files without terminating the server", async t => {
  const directory = await mkdtemp(join(tmpdir(), "spades-http-"));
  const server = createServer((req, res) => {
    serveStatic(req, res, directory).catch(() => res.writeHead(500).end());
  });
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); });
  await writeFile(join(directory, "index.html"), "<h1>Spades</h1>");
  await writeFile(join(directory, "app.js"), "export default 1;");
  await mkdir(join(directory, "empty"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, status, method] of [["/", 200], ["/room/ABC", 200], ["/app.js", 200], ["/missing.js", 404], ["/%E0%A4%A", 400], ["/..%2fsecret", 403], ["/empty/", 404], ["/", 405, "POST"], ["/", 200, "HEAD"], ["/missing.js", 404, "HEAD"]]) {
    const response = await fetch(base + path, { method: method ?? "GET" });
    assert.equal(response.status, status, `${method ?? "GET"} ${path}`);
    const body = await response.text();
    if (method === "HEAD") assert.equal(body, "");
    if (path === "/app.js") assert.match(response.headers.get("content-type"), /javascript/);
  }
  await rm(join(directory, "index.html"));
  assert.equal((await fetch(base + "/")).status, 404);
  assert.equal((await fetch(base + "/deep/link")).status, 404);
  assert.equal((await fetch(base + "/deep/link", { method: "HEAD" })).status, 404);
  assert.equal((await fetch(base + "/app.js")).status, 200);
});

test('precompressed hashed assets negotiate encoding, cache immutably, and revalidate without a body', async t => {
  const { gzipSync, brotliCompressSync } = await import('node:zlib');
  const directory = await mkdtemp(join(tmpdir(), 'spades-cached-http-'));
  const server = createServer((req,res) => void serveStatic(req,res,directory).catch(() => res.writeHead(500).end()));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(directory,{recursive:true,force:true}); });
  await mkdir(join(directory,'assets'));
  const source = 'export const value = 1;'.repeat(200);
  const file = join(directory,'assets','index-ABC123xy.js');
  await writeFile(join(directory,'index.html'),'<h1>Fresh HTML</h1>');
  await writeFile(file,source); await writeFile(file+'.gz',gzipSync(source)); await writeFile(file+'.br',brotliCompressSync(source));
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [accept,expected] of [['br, gzip','br'],['br;q=0, gzip','gzip'],['gzip;q=0.9, br;q=0.2','gzip'],['identity',null],['br;q=0,gzip;q=0',null]]) {
    const response=await fetch(base+'/assets/index-ABC123xy.js',{headers:{'accept-encoding':accept}});
    assert.equal(response.headers.get('content-encoding'),expected);
    assert.match(response.headers.get('cache-control'),/immutable/);
    assert.equal(response.headers.get('vary'),'Accept-Encoding');
    assert.equal(await response.text(),source);
    const cached=await fetch(base+'/assets/index-ABC123xy.js',{headers:{'accept-encoding':accept,'if-none-match':response.headers.get('etag')}});
    assert.equal(cached.status,304); assert.equal(await cached.text(),'');
  }
  const head=await fetch(base+'/assets/index-ABC123xy.js',{method:'HEAD',headers:{'accept-encoding':'br'}});
  assert.equal(head.headers.get('content-encoding'),'br'); assert.equal(await head.text(),'');
  assert.equal((await fetch(base)).headers.get('cache-control'),'no-cache');
  await rm(file+'.br'); await rm(file+'.gz');
  assert.equal(await (await fetch(base+'/assets/index-ABC123xy.js',{headers:{'accept-encoding':'br,gzip'}})).text(),source);
});
