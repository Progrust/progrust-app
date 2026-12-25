// 静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）で撮るページの、共通の部分。
// アプリと同じ表示エンジン（WebKit）のウィンドウに開かれ（capture.swift）、1 フレームを表示する。
//
// 表示するものの指定は、ページと同じ場所の /input.json から読む（stills.ts が渡す）。
// 1 フレームの表示には、アプリの動画のプレーヤーと同じパッケージの Thumbnail を使う。
// 書体は、アプリ（src/main.tsx）と同じファイルを読み込む。
//
// 表示が終わるか、表示できないと分かると、window.progrustStill.done を呼ぶ。window.progrustStill は、
// capture.swift が、このページのコードより先に用意する。例外と console のエラーも、そこで集める。
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { Thumbnail, type ThumbnailRef } from "@remotion/player";
import "../../src/fonts/fonts.css";
import { FPS } from "../../src/video/timeline";
import { HEIGHT, WIDTH } from "./size";
import "./page.css";

// 撮るもの。component は、フレームのほかに何も受け取らない。
export type Still = {
  component: ComponentType;
  theme: "light" | "dark";
  durationInFrames: number;
  frame: number;
};

declare global {
  interface Window {
    progrustStill: {
      // failure は、表示できなかったときの例外。2 回目からの呼び出しは、何もしない。
      done: (failure: unknown, value: unknown) => void;
      consoleErrors: string[];
    };
  }
}

const { done, consoleErrors } = window.progrustStill;

// Thumbnail の中身が見えるようになるのを待つ。Thumbnail は、中身を透明（opacity: 0）で描いてから、大きさを
// 測って見えるようにする。待たないと、その間に撮った画像が、背景だけになる。
async function visible(container: Element) {
  const isVisible = () => getComputedStyle(container).opacity === "1";
  if (isVisible()) return;
  await new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (!isVisible()) return;
      observer.disconnect();
      resolve();
    });
    observer.observe(container, { attributeFilter: ["style"] });
  });
}

// レイアウトを確定させ、使う書体と画像の読み込みを待つ。読み込めなかった画像は、capture.swift が記録する。
async function settle() {
  await Promise.all(
    [...document.images].map((image) =>
      image.complete
        ? undefined
        : new Promise((resolve) => {
            image.addEventListener("load", resolve, { once: true });
            image.addEventListener("error", resolve, { once: true });
          }),
    ),
  );
  // 書体の読み込みは、レイアウトのときに始まる。
  document.body.getBoundingClientRect();
  await document.fonts.ready;
  for (const font of document.fonts) {
    if (font.status === "error") {
      consoleErrors.push(`書体を読み込めない: ${font.family}`);
    }
  }
}

async function show({ component, theme, durationInFrames, frame }: Still) {
  // アプリ（src/theme.ts）と同じく、ルート要素に付ける。寄せ（Camera）でステージの外が映るときの背景も、
  // アプリの動画の枠と同じ色になる。
  document.documentElement.dataset.theme = theme;
  const rootElement = document.getElementById("root");
  if (rootElement === null) throw new Error("#root が見つからない");
  const container = await new Promise<HTMLElement>((resolve) => {
    // 描画の例外は Thumbnail が受け止める。console のエラーとは分けて、表示の失敗にする。
    const root = createRoot(rootElement, {
      onCaughtError: (e) => done(e, null),
      onUncaughtError: (e) => done(e, null),
    });
    root.render(
      <Thumbnail
        ref={(thumbnail: ThumbnailRef | null) => {
          const node = thumbnail?.getContainerNode();
          if (node) resolve(node);
        }}
        component={component}
        compositionWidth={WIDTH}
        compositionHeight={HEIGHT}
        durationInFrames={durationInFrames}
        fps={FPS}
        frameToDisplay={frame}
        style={{ width: WIDTH, height: HEIGHT }}
        errorFallback={() => null}
        noSuspense
      />,
    );
  });
  await visible(container);
  await settle();
}

// ページを始める。plan は、読んだ指定から、撮るもの（撮らないときは null）と、結果として返す値を決める。
export function startPage<Input>(
  plan: (input: Input) => { still: Still | null; value?: unknown },
) {
  const run = async () => {
    const response = await fetch(`/input.json${location.search}`);
    const { still, value = null } = plan((await response.json()) as Input);
    if (still !== null) await show(still);
    done(null, value);
  };
  run().catch((e: unknown) => done(e, null));
}
