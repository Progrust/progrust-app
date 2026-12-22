// シーン void の見た目の部品。
//
// 見出しの下、左にコード（void）、右の列に、上から void-output、callout（A と B を同じ位置で入れ替える）を置く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「値を返さない関数は、void と書く」だけ（シーンの先頭）
//   2: ＋ コード（v1）
//   3: 3〜5 行目を残して、ほかを淡くする（v2 の「3 行目」）
//   4: 3 行目の先頭の void にマーカー（v2 の「void」）
//   5: 前のマーカーを消し、8・9 行目を残す。print_seat(12) と print_seat(13) にマーカー（v3 の「8 行目」）
//   6: ＋ void-output（v3 の「12 番」）
//   7: 前のマーカーを消し、3〜5 行目を残す（v4 の「return」）
//   8: ＋ callout A（v5 の「return」）
//   9: 見出しを「引数が無いことも、void と書く」に入れ替え、callout A を消し、7 行目だけを残して、
//      7 行目の void にマーカー（v6 の「7 行目」）
//  10: ＋ callout B（A と同じ位置。v7 の「void」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・5・7・9: 淡くする行を入れ替える（8 フレーム）。
//   状態 4・5・9: マーカーを 12 フレームで描き、消すときは 8 フレーム。状態 6・8・10: 出力と callout が現れる
//   （16 フレーム）。状態 9: 前の見出しが消え始めてから 6 フレーム後に、次の見出しが現れる。callout A は
//   8 フレームで消える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BODY_CAMERA,
  dimLines,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  SwapHeading,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(1, 11);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [3, 4, 5];
  if (state === 5 || state === 6) return [8, 9];
  if (state === 7 || state === 8) return [3, 4, 5];
  if (state >= 9) return [7];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "markVoid", line: 3, text: "void", nth: 1, from: 4, to: 4 },
  { key: "markCall12", line: 8, text: "print_seat(12)", from: 5, to: 6 },
  { key: "markCall13", line: 9, text: "print_seat(13)", from: 5, to: 6 },
  { key: "markMainVoid", line: 7, text: "void", from: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・output・calloutA・calloutB（現れる）、calloutAOut（消える）、
// headOut・headIn（見出し）と、MARKS の key（マーカー）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function VoidView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="値を返さない関数は、void と書く"
        second="引数が無いことも、void と書く"
        outT={at("headOut", 9)}
        inT={at("headIn", 9)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="void"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("output", 6))}>
          <CodeBlock block="void-output" />
        </div>
        <div className="swap">
          <div
            className="stack"
            style={inOut(at("calloutA", 8), at("calloutAOut", 9))}
          >
            <div className="callout info">
              途中で終わるときは、
              <br />
              <code>return;</code> とだけ書きます。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("calloutB", 10))}>
              引数の無い関数は、
              <br />
              丸括弧に <code>void</code> と書きます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
