// シーン scope（ローカル変数のスコープ）の見た目の部品。
//
// 見出しの下、左にコード（scope。3 行目から。count と sum の範囲の枠あり）、その下に内容の幅いっぱいの clang の
// エラー（scope-build）、右の列に callout A と B（同じ位置で入れ替える）を置く。枠は、現れる前から（進み具合 0 で）
// 渡しておき、コードの本文の左端が動かないようにする。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「変数は、囲む波括弧の中だけで使える」だけ（シーンの先頭）
//   2: ＋ コード（枠はまだ見えない。k1）
//   3: 4 行目の count と 6 行目の sum にマーカー（k2 の「ローカル変数」）
//   4: マーカーを消し、count の枠（4〜11 行目。k3 の「count」）
//   5: ＋ sum の枠（6〜8 行目。k4 の「sum」）
//   6: 9 行目の sum に波線（k5 の「9 行目」）
//   7: ＋ scope-build（k5b の「下のような」。k5c では変えない）
//   8: ＋ callout A（k6 の「後でも使う変数」）
//   9: callout A を callout B に入れ替える（k7 の「同じ名前」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: マーカーを 12 フレームで描く（消すときは 8 フレーム）。
//   状態 4・5: 枠が現れる（16 フレーム）。状態 6: 波線を 12 フレームで描く。状態 7: エラーが現れる（6 フレーム）。
//   状態 8: callout A が現れる（16 フレーム）。状態 9: callout A が 8 フレームで消えてから、callout B が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BODY_CAMERA,
  fade,
  inOut,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = BODY_CAMERA;

export const MARKS: readonly StateMark[] = [
  { key: "markCount", line: 4, text: "count", from: 3, to: 3 },
  { key: "markSum", line: 6, text: "sum", from: 3, to: 3 },
];

export const WAVES: readonly StateMark[] = [
  { key: "wave", line: 9, text: "sum", from: 6 },
];

// p（省ける）: 動きの進み具合。キーは code・build・calloutA・calloutB（現れる）、calloutAOut（消える）、
// countScope・sumScope（枠）と、MARKS・WAVES の key。
export default function ScopeView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>変数は、囲む波括弧の中だけで使える</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="scope"
          scopes={[
            { label: "count", from: 4, to: 11, progress: at("countScope", 4) },
            { label: "sum", from: 6, to: 8, progress: at("sumScope", 5) },
          ]}
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(WAVES, state, p)}
        />
      </div>
      <div className="pos-right">
        <div className="swap">
          <div
            className="stack"
            style={inOut(at("calloutA", 8), at("calloutAOut", 9))}
          >
            <div className="callout warn">
              if の後でも使う変数は、
              <br />
              if の前で宣言します。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("calloutB", 9))}>
              同じ名前でも、スコープが
              <br />
              違えば、別の変数です。
            </div>
          </div>
        </div>
      </div>
      <div className="pos-build" style={fade(at("build", 7))}>
        <CodeBlock block="scope-build" />
      </div>
    </Stage>
  );
}
