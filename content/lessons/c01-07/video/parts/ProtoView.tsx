// シーン proto（プロトタイプ宣言）の見た目の部品。
//
// 見出しの下、左にコード（はじめは noproto、後で proto。上端は同じ位置）、その下に内容の幅いっぱいの clang の
// エラー（noproto-build。1 行で入りきらないので、右端をぼかして消す）、右の列に、上から proto-output、callout B を
// 置く。callout A は、proto-output がまだ無いので、右の列の上端に置く。まだ出していないものは、場所を取ったまま
// 隠しておく。
//
// 状態:
//   1: 見出し「後ろで定義した関数は、まだ使えない」だけ（シーンの先頭）
//   2: ＋ コード noproto（p1）
//   3: ＋ noproto-build（p2 の「下のような」）
//   4: noproto の 4 行目の total_price に波線（p3 の「4 行目」）
//   5: ＋ callout A。4 行目と 9 行目を残して、ほかを淡くする（p4 の「上から」）
//   6: 見出しを「プロトタイプ宣言で、先に知らせる」に入れ替え、noproto-build・callout A・波線を消し、淡くしたのを
//      戻す（p5 の先頭）。コードを proto にし、3・4 行目を差し込む（p5 の「文を」）
//   7: 3 行目と 11 行目を残して、ほかを淡くする（p6 の「3 行目」）。3 行目の終わりの ; にマーカー（p6 の
//      「セミコロン」）
//   8: マーカーを消し、淡くしたのを戻す。＋ proto-output（p7 の「合計」）
//   9: ＋ callout B（p8 の「stdio.h」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: エラーが現れる（6 フレーム）。
//   状態 4: 波線を 12 フレームで描く。状態 5・7・8: 淡くする・戻す（8 フレーム）。
//   状態 6: 見出しを入れ替え、エラー・callout A・波線は 8 フレームで消す。差し込みは、3・4 行目の間を 8 フレームで
//   開け、続けて 3 行目を 22 フレームで入力する。
//   状態 7: マーカーを 12 フレームで描く。状態 8・9: 出力と callout B が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type LinesSpec } from "../../../../../src/video";
import {
  BODY_CAMERA,
  dimLines,
  fade,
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

export const states = 9;

export const camera: CameraView = BODY_CAMERA;

export const NOPROTO_LINES = lineRange(3, 11);
export const PROTO_LINES = lineRange(3, 13);

export function noprotoKeep(state: number): number[] | undefined {
  return state === 5 ? [4, 9] : undefined;
}

export function protoKeep(state: number): number[] | undefined {
  return state === 7 ? [3, 11] : undefined;
}

export const WAVES: readonly StateMark[] = [
  { key: "wave", line: 4, text: "total_price", from: 4, to: 5 },
];

export const MARKS: readonly StateMark[] = [
  { key: "markSemi", line: 3, text: ";", from: 7, to: 7 },
];

// p（省ける）: 動きの進み具合。キーは code・build・calloutA・output・calloutB（現れる）、buildOut・calloutAOut
// （消える）、headOut・headIn（見出し）、wave（波線）、markSemi（マーカー）、proto（1 でコードを proto にする）、
// open（3・4 行目の間の開き具合）、typed（3 行目の入力の進み具合）。
// noprotoDim・protoDim（省ける）: コードの行を淡くする度合い。
export default function ProtoView({
  state,
  p,
  noprotoDim,
  protoDim,
}: {
  state: number;
  p?: Prog;
  noprotoDim?: Dim;
  protoDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const showProto = at("proto", 6) >= 1;
  const open = pv(p, "open", 1);
  const typed = pv(p, "typed", 1);
  const protoLines = dimLines(PROTO_LINES, protoKeep(state), protoDim);
  const inserted: LinesSpec =
    open < 1 || typed < 1
      ? {
          3: { ...protoLines[3], open, typed },
          4: { ...protoLines[4], open },
        }
      : {};
  return (
    <Stage>
      <SwapHeading
        first="後ろで定義した関数は、まだ使えない"
        second="プロトタイプ宣言で、先に知らせる"
        outT={at("headOut", 6)}
        inT={at("headIn", 6)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        {showProto ? (
          <CodeBlock
            block="proto"
            marks={stateMarks(MARKS, state, p)}
            lines={{ ...protoLines, ...inserted }}
          />
        ) : (
          <CodeBlock
            block="noproto"
            errors={stateMarks(WAVES, state, p)}
            lines={dimLines(NOPROTO_LINES, noprotoKeep(state), noprotoDim)}
          />
        )}
      </div>
      <div className="pos-right">
        <div className="swap">
          <div className="stack">
            <div style={reveal(at("output", 8))}>
              <CodeBlock block="proto-output" />
            </div>
            <div className="callout info" style={reveal(at("calloutB", 9))}>
              printf の宣言は、stdio.h に
              <br />
              書かれています。
            </div>
          </div>
          <div
            className="swap-over stack"
            style={inOut(at("calloutA", 5), at("calloutAOut", 6))}
          >
            <div className="callout info">
              コンパイラは、ファイルを
              <br />
              上から順に読みます。
            </div>
          </div>
        </div>
      </div>
      <div
        className="pos-build fade-right"
        style={fade(at("build", 3) * (1 - at("buildOut", 6)))}
      >
        <CodeBlock block="noproto-build" />
      </div>
    </Stage>
  );
}
