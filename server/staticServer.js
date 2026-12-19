import { pipeline } from "node:stream/promises";
import { promises as fs } from "node:fs";
import { extname, resolve, sep } from "node:path";

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff": "font/woff",
  ".woff2": "font/woff2"
};

export async function serveStatic(request, response, distDirectory) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405).end("Method not allowed");
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end("Invalid URL");
    return;
  }
  let filePath = resolve(distDirectory, `.${pathname}`);
  if (filePath !== distDirectory && !filePath.startsWith(`${distDirectory}${sep}`)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const info = await fs.stat(filePath);
    if (info.isDirectory()) {
      filePath = resolve(filePath, "index.html");
      await fs.stat(filePath);
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (extname(filePath)) {
      response.writeHead(404).end("Not found");
      return;
    }
    filePath = resolve(distDirectory, "index.html");
  }
  const extension = extname(filePath);
  response.setHeader("Content-Type", mimeTypes[extension] ?? "application/octet-stream");
  const immutable = /[/\\]assets[/\\][^/\\]+-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(filePath);
  response.setHeader("Cache-Control", immutable ? "public, max-age=31536000, immutable" : "no-cache");
  if (immutable) {
    response.setHeader("Vary", "Accept-Encoding");
    const accepted = new Map(String(request.headers["accept-encoding"] ?? "").split(",").map(part => {
      const [name, ...parameters] = part.trim().toLowerCase().split(";");
      const q = parameters.find(parameter => parameter.trim().startsWith("q="));
      const quality = q ? Number(q.trim().slice(2)) : 1;
      return [name, Number.isFinite(quality) && quality >= 0 && quality <= 1 ? quality : 0];
    }));
    const choices = [["br", ".br"], ["gzip", ".gz"]]
      .map(([name, suffix]) => ({ name, suffix, quality: accepted.get(name) ?? accepted.get("*") ?? 0 }))
      .filter(choice => choice.quality > 0).sort((a, b) => b.quality - a.quality);
    for (const choice of choices) {
      try {
        await fs.access(filePath + choice.suffix);
        filePath += choice.suffix;
        response.setHeader("Content-Encoding", choice.name);
        break;
      } catch (error) { if (error.code !== "ENOENT") throw error; }
    }
  }
  // Open before sending headers so missing files and read failures are HTTP errors.
  let file;
  try {
    file = await fs.open(filePath, "r");
  } catch (error) {
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end("File unavailable");
    return;
  }
  const info = await file.stat();
  const etag = `W/"${info.size}-${info.mtimeMs}"`;
  response.setHeader("ETag", etag);
  if (request.headers["if-none-match"]?.split(",").map(value => value.trim()).includes(etag)) {
    await file.close();
    response.writeHead(304).end();
    return;
  }
  response.setHeader("Content-Length", info.size);
  if (request.method === "HEAD") {
    await file.close();
    response.writeHead(200).end();
    return;
  }
  try {
    await pipeline(file.createReadStream({ autoClose: false }), response);
  } catch (error) {
    if (!response.destroyed) throw error;
  } finally {
    await file.close();
  }
}

