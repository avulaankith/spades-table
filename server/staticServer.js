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
  response.setHeader("Content-Type", mimeTypes[extname(filePath)] ?? "application/octet-stream");
  // Open before sending headers so missing files and read failures are HTTP errors.
  let file;
  try {
    file = await fs.open(filePath, "r");
  } catch (error) {
    response.writeHead(error.code === "ENOENT" ? 404 : 500).end("File unavailable");
    return;
  }
  if (request.method === "HEAD") {
    await file.close();
    response.writeHead(200).end();
    return;
  }
  const stream = file.createReadStream();
  stream.on("error", () => response.destroy());
  stream.pipe(response);
}

