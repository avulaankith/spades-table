import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformWithEsbuild } from "vite";

const sourceUrl = new URL("./ThemeToggle.jsx", import.meta.url);
const { code } = await transformWithEsbuild(await readFile(sourceUrl, "utf8"), sourceUrl.pathname, { loader: "jsx", jsx: "automatic" });
const resolved = code.replace(/from "([^"]+)"/g, (_, name) => `from ${JSON.stringify(import.meta.resolve(name))}`);
const { default: ThemeToggle } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString("base64")}`);

for (const [saved, expected] of [["light", "Dark mode"], ["dark", "Light mode"], ["invalid", "Light mode"], [null, "Light mode"]]) {
  test(`theme toggle offers ${expected} for saved preference ${saved}`, () => {
    const previousWindow = globalThis.window;
    const previousError = console.error;
    globalThis.window = { localStorage: { getItem: () => saved } };
    console.error = (message, ...args) => {
      if (!String(message).includes("useLayoutEffect does nothing on the server")) previousError(message, ...args);
    };
    try {
      assert.match(renderToStaticMarkup(createElement(ThemeToggle)), new RegExp(`>${expected}</button>`));
    } finally {
      console.error = previousError;
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    }
  });
}
