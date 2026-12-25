---
type: Specification
title: "動画のシーンの書き方"
description: "シーンを React（TSX）の部品として書くときの決まり（`index.tsx` の default export、現在のフレームだけから絵を決めること、レッスン専用の CSS で動画のデザインシステムの部品の見た目を上書きしないこと、画像と図の扱い）と、共通部品（`useCues()`・`useLesson()`・`LessonTitle`・`CodeBlock`・`Camera`）と、見た目の部品（`video/parts/{名前}.tsx` に置き、状態の番号 `state` を受け取ってその状態の画面を返す部品と、状態の数 `states`）の形を定める。"
---

シーンは React（TSX）の部品として書く。使える要素と部品、動き、レイアウトは制限しない。守ることは、この節の決まりと [動画でのコードの表示](code-display.md)〜[動画のコードの禁止事項](prohibited-code.md) とする。

`index.tsx` は、シーンの ID をキー、そのシーンを描く部品を値とするオブジェクトを default export する。

```tsx
// index.tsx（import は省略）
export default {
  title: TitleScene,
  move: MoveScene,
};
```

- `index.tsx` のキーは、台本の `scenes` の ID と過不足なく一致させる。
- アプリは、タイムライン（[動画のタイムラインと合図](timeline-and-cues.md)）に従ってシーンを順に表示し、音声を再生する。動画のコードには、シーンを並べる処理と音声を再生する処理を書かない。
- シーンの部品は、基準サイズ（1280×720）の領域に描く。props は受け取らない。
- シーンの中の現在の位置は、Remotion の `useCurrentFrame()` で得る（シーンの先頭が 0）。シーンの長さは、`useVideoConfig()` の `durationInFrames` で得る。
- 絵は、現在のフレームだけから決まるように書く。同じフレームは、通して再生したときも、再生位置を移した直後も、同じ絵になる。CSS のアニメーションとトランジション、タイマー、乱数は使わない。
- 見た目は、動画のデザインシステムのトークン（CSS 変数）と部品のクラス（`callout`・`mark` など）で指定する。
- レッスン専用の部品と CSS を、`video/` の中に作ってよい。CSS は普通の CSS で書く。CSS の効く範囲は [動画を構成するファイル](structure.md) に定める。
  - レッスン専用の CSS で、動画のデザインシステム（[画面の見た目とテーマ](../../screens/appearance.md)「デザインシステム」）が定める部品（`callout`・コードブロックなど、部品のクラスと共通部品が出力するもの）の見た目（色・書体・文字の大きさ・余白・線・角丸・影）を上書きしない。部品の位置・幅・高さ・並びは変えてよい。
  - 部品の見た目が足りないときは、レッスンで上書きせず、動画のデザインシステムに部品か種類を足して、全レッスンで使う。
- 画像は、レッスンの `assets/` か全レッスン共通の `content/assets/` に置いたファイルを import して使う。
- 図（SVG）には `role="img"` と、図の要点を表す `aria-label` を付ける。画像には `alt` を付ける。

**共通部品**

全レッスンで使う部品を `src/video/` に用意する。動画のコードは、ここから import して使う。

| 部品 | 役割 |
|---|---|
| `useCues()` | 合図の関数 `at`・`endOf`（[動画のタイムラインと合図](timeline-and-cues.md)）を返す。シーンの部品の中で呼ぶ |
| `useLesson()` | アプリが指定した章とレッスン定義から、章の番号・章名・レッスンの番号・レッスン名を返す |
| `LessonTitle` | 表紙のレッスン名。`lesson.json` の `title` を表示する。現れる動きの進み具合を `progress`（0〜1）で渡せる。省くと、動き終わった画面になる |
| `CodeBlock` | 台本の `code_blocks` の 1 件を表示する（[動画でのコードの表示](code-display.md)） |
| `Camera` | 寄せ。基準サイズの領域のうち、映す範囲（左上の位置と倍率）を指定する |
| 動きの補助 | 進み具合の計算、補間、要素の出現などの関数 |

- 最初のシーンは表紙とし、`LessonTitle` を 1 つ表示する。
- そのレッスン自身の章の番号・章名・レッスンの番号・レッスン名を画面に出すときは、`LessonTitle` か `useLesson()` を使う。動画のコードに書き写さない。
- ほかの章やレッスンを、図や文で指すときは、番号や名前を動画のコードに書いてよい。章やレッスンの並びか名前を変えたときは、ナレーションと一緒に、画面の番号と名前も直す。
- 章の番号とレッスンの番号は、同じ言語の章の中での位置と、言語ごとの表示の形（Rust は「第4章」「4-4」、C は「C 第1章」「C1-4」）に従う（[章とレッスンの並びの形式（chapters.json）](../chapters-json.md)「章とレッスンの番号」）。文の中では、「C の第 2 章と第 3 章で」のように、文に合う形にしてよい。C のレッスンで Rust の章を指すときは、「Rust の第 4 章」のように、どちらの言語の章かが分かるように書く。
- 寄せる倍率と動きの速さは、動画のデザインシステムに従う（[動画の作成ルール](../../content-guidelines/video.md)「動きと画面の量」）。

```tsx
// シーンの例（import は省略）
export const MoveScene = () => {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 文 m5 の開始から 0.5 秒後に、3 行目の s1 にマーカーを引く
  const marked = frame >= at("m5", 0.5) ? 1 : 0;
  return <CodeBlock block="main" marks={[{ line: 3, text: "s1", progress: marked }]} />;
};
```

**見た目の部品**

シーンの見た目を、時間から切り離して、状態ごとに描く部品を、見た目の部品とする。シーンは、見た目の部品を import し、合図で状態を切り替え、状態の間の動きを足して使う。見た目の部品は、静止画を保存するツール（[教材の動画の静止画を保存するツール](../../content-guidelines/stills-tool.md)）で、音声が無くても状態ごとに画像にできる。

- 置き場所は `video/parts/{名前}.tsx` とし、1 ファイルに 1 部品を置く。`{名前}` は部品の名前（例: `HeapView`）。
- 部品は default export する。props の `state`（状態の番号。1 から始まる整数）を受け取り、その状態の画面を返す。
- 状態の数は、同じファイルで `export const states = 3;` のように、1 以上の整数で書く。
- 部品は、シーンと同じく、基準サイズ（1280×720）の画面全体を返す。いちばん外の要素は、動画のデザインシステムのステージ（`video-stage` のクラスの要素）にする。
- 部品の中では、時間（`useCurrentFrame()`）と合図（`useCues()`）を使わない。絵は `state` と props だけから決める。`useLesson()`・`LessonTitle`・`CodeBlock` などの共通部品は使える。
- 動きのために、`state` のほかの props を足してよい。足す props は省けるものにし、省いたときは、その状態の動き終わった画面にする。静止画を保存するツールは、`state` だけを渡す。

```tsx
// video/parts/HeapView.tsx（import は省略）
// 状態 1: スタックだけ。状態 2: ヒープに値を置く。状態 3: 矢印でつなぐ。
export const states = 3;

export default function HeapView({ state }: { state: number }) {
  return (
    <div className="video-stage" data-layout="diagram">
      <Stack />
      {state >= 2 && <Heap />}
      {state >= 3 && <Arrow />}
    </div>
  );
}
```
