// 静止画を撮るページ（scene.html・part.html）を、アプリと同じ道具（Vite）でまとめ、WebKit に渡す。
// レッスン専用の CSS の変換も、アプリと同じプラグイン（tools/lesson-videos.ts）を使う。
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { lessonVideos } from "../lesson-videos.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

export type PageName = "scene" | "part";

// ページをまとめて、outDir に書き出す。まとめられないときは例外を投げる。
export async function bundlePage(options: {
  page: PageName;
  // レッスンのディレクトリの親（`{教材のディレクトリ}/lessons`）。
  lessonsDir: string;
  // ページが読み込む名前と、向けるファイル。
  aliases: { [name: string]: string };
  outDir: string;
}): Promise<void> {
  const [{ build }, { default: react }] = await Promise.all([
    import("vite"),
    import("@vitejs/plugin-react"),
  ]);
  await build({
    configFile: false,
    root: ROOT,
    mode: "production",
    logLevel: "silent",
    publicDir: false,
    plugins: [lessonVideos({ lessonsDir: options.lessonsDir }), react()],
    resolve: {
      alias: options.aliases,
      // 教材のディレクトリがリポジトリの外にあっても、react・remotion をリポジトリから読む。
      dedupe: ["react", "react-dom", "remotion"],
    },
    build: {
      outDir: options.outDir,
      emptyOutDir: true,
      // 撮ってすぐに捨てるので、縮めない。例外の文言も読みやすいままになる。
      minify: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: Infinity,
      rolldownOptions: {
        input: join(ROOT, "tools/content-stills", `${options.page}.html`),
      },
    },
  });
}

const TYPES: { [extension: string]: string } = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

export interface PageServer {
  // 指定を渡して撮るページの URL。
  url: (input: unknown) => string;
  close: () => void;
}

// まとめたページを、この Mac の中だけに配る。撮るものの指定は、/input.json?{番号} で渡す（page.tsx）。
export async function servePage(
  page: PageName,
  outDir: string,
): Promise<PageServer> {
  const inputs: string[] = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/input.json") {
      const input = inputs[Number(url.search.slice(1))];
      response.writeHead(input === undefined ? 404 : 200, {
        "content-type": TYPES[".json"],
      });
      response.end(input);
      return;
    }
    const path = normalize(join(outDir, decodeURIComponent(url.pathname)));
    if (!path.startsWith(outDir + sep)) {
      response.writeHead(404).end();
      return;
    }
    readFile(path).then(
      (body) => {
        response.writeHead(200, {
          "content-type": TYPES[extname(path)] ?? "application/octet-stream",
          // 名前に中身のハッシュが付くので、同じレッスンのページの間で読み直さない。
          "cache-control": "max-age=3600, immutable",
        });
        response.end(body);
      },
      () => response.writeHead(404).end(),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: (input) => {
      inputs.push(JSON.stringify(input));
      return `http://127.0.0.1:${port}/tools/content-stills/${page}.html?${inputs.length - 1}`;
    },
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
