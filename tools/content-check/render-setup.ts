// 動画を画面なしの Chrome で描画するための、共通の準備。
// 教材チェックツールの描画（render.ts。検査「描画」「表紙」）と、教材の動画の静止画を保存するツール
// （tools/content-stills/）が使う。
//
// - 入口（Remotion の Composition を置いた .tsx）を、Remotion のバンドラーでバンドルする。入口が読み込む
//   名前（alias）を、レッスンのファイルに向ける。レッスン専用の CSS の変換は、アプリの Vite のプラグインと
//   同じものを使う。
// - 画面なしの Chrome（Chrome Headless Shell）を用意して開く。
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HeadlessBrowser } from "@remotion/renderer";
import type { RenderCssLoaderOptions } from "./render-css-loader.ts";
import { isRecord } from "./video-files.ts";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CSS_LOADER = fileURLToPath(
  new URL("./render-css-loader.ts", import.meta.url),
);

// エラーの 1 行目。
export function firstLine(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return text.trim().split("\n")[0];
}

export interface LessonBundleOptions {
  // バンドルする入口のファイル。
  entryPoint: string;
  // レッスンの video/ のディレクトリ。この中の CSS を、レッスン専用の CSS として変換する。
  videoDir: string;
  lessonId: string;
  // 入口が読み込む名前と、向けるファイル。
  aliases: { [name: string]: string };
  // バンドルの作業領域（空のディレクトリ）。
  workDir: string;
  // バンドルのために読んだファイルと、探したが無かったファイル（絶対パス。ディレクトリも混ざる）を受け取る。
  onFiles?: (read: Iterable<string>, notFound: Iterable<string>) => void;
}

// webpack の設定に、入口が読み込む名前と、CSS の変換を足す。
// webpack の型を直接は読み込まないので、使う部分だけの形にする。
interface WebpackConfig {
  resolve?: {
    alias?: unknown;
    modules?: string[];
  };
  module?: { rules?: unknown[] };
  plugins?: unknown[];
}

// webpack が記録した、読んだファイルと、探したが無かったファイルを渡すプラグイン。
function filesPlugin(onFiles: NonNullable<LessonBundleOptions["onFiles"]>) {
  interface Stats {
    compilation: {
      fileDependencies: Iterable<string>;
      missingDependencies: Iterable<string>;
    };
  }
  interface Compiler {
    hooks: {
      done: { tap: (name: string, done: (stats: Stats) => void) => void };
    };
  }
  return {
    apply: (compiler: Compiler) =>
      compiler.hooks.done.tap("progrust-files", ({ compilation }) =>
        onFiles(compilation.fileDependencies, compilation.missingDependencies),
      ),
  };
}

function overrideWebpack<T extends WebpackConfig>(
  config: T,
  options: LessonBundleOptions,
): T {
  const videoDir = realpathSync(options.videoDir);
  const loader = (loaderOptions: RenderCssLoaderOptions) => ({
    loader: CSS_LOADER,
    options: loaderOptions,
  });
  const alias = config.resolve?.alias;
  return {
    ...config,
    resolve: {
      ...config.resolve,
      alias: {
        ...(isRecord(alias) ? alias : {}),
        ...Object.fromEntries(
          Object.entries(options.aliases).map(([name, path]) => [
            `${name}$`,
            path,
          ]),
        ),
      },
      // 教材のディレクトリがリポジトリの外にあっても、react・remotion をリポジトリから読む。
      modules: [
        ...(config.resolve?.modules ?? ["node_modules"]),
        join(ROOT, "node_modules"),
      ],
    },
    module: {
      ...config.module,
      rules: [
        {
          test: /\.css$/i,
          include: videoDir,
          enforce: "pre",
          use: [loader({ lessonId: options.lessonId })],
        },
        ...(config.module?.rules ?? []),
      ],
    },
    plugins: [
      ...(config.plugins ?? []),
      ...(options.onFiles ? [filesPlugin(options.onFiles)] : []),
    ],
  };
}

// 入口をバンドルし、描画に使う serveUrl を返す。バンドルできないときは例外を投げる。
export async function bundleLesson(
  options: LessonBundleOptions,
): Promise<string> {
  const { bundle } = await import("@remotion/bundler");
  return bundle({
    entryPoint: options.entryPoint,
    outDir: join(options.workDir, "bundle"),
    rootDir: ROOT,
    publicDir: join(options.workDir, "public"),
    enableCaching: false,
    onProgress: () => {},
    webpackOverride: (config) => overrideWebpack(config, options),
  });
}

// 画面なしの Chrome を用意して開く。無ければ、ダウンロードする。用意できないときは例外を投げる。
export async function openRenderBrowser(): Promise<HeadlessBrowser> {
  const { ensureBrowser, openBrowser } = await import("@remotion/renderer");
  await ensureBrowser({ logLevel: "error" });
  return openBrowser("chrome", {
    chromeMode: "headless-shell",
    chromiumOptions: { gl: "swangle" },
    logLevel: "error",
  });
}
