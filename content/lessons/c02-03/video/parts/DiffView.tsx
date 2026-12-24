// シーン diff（ポインタ同士の引き算）の見た目の部品。
//
// 左にコード（diff。幅 580）、右の列に図（上の段が fish、下の段が best の箱。x 180〜330）。best の矢印は、指す要素の
// 箱の右寄りに着ける（進む矢印と交わらないようにするため）。図の下（y 385）で diff-output → callout を入れ替える。
//
// 状態:
//   1: 見出し「引き算で、要素いくつ分離れているかが分かる」だけ（シーンの先頭）
//   2: ＋ コード（d1 の「これは」）と、図の fish（「いちばん多く釣れた日」）
//   3: 5 行目を残して淡くし、best にマーカー。best の箱（0x1000）、先頭の要素の上の 0x1000 と矢印（d2 の「5 行目」。
//      箱は「指すポインタ」、矢印は「先頭の要素」）
//   4: 7・8 行目を残し、&fish[i] にマーカー。矢印の先が 2 番目（0x1004）、続けて 3 番目（0x1008）の要素へ移る
//      （d3 の「8 行目」「見つかるたびに」「その要素に」）
//   5: 3 番目の要素が主役。11 行目を残し、best - fish にマーカー（d4 の「31」と「11 行目」）
//   6: 2 番目、3 番目への進む矢印を順に描く（d5 の「要素いくつ分」）
//   7: 進む矢印の下に「8 バイト」、続けて「要素 2 つ分」に入れ替える（d6）
//   8: マーカーを消し、12 行目を残す。diff-output（d7 の「実行すると」）
//   9: 淡くしたのを戻し、diff-output を callout（warn）に入れ替える（d8 の「同じ配列」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の部品は不透明度だけで現れる
//   （12 フレーム）。矢印と進む矢印は線を 18 フレームで描く。矢印の先の移動は 30 フレーム。値は、古い値が 8 フレームで
//   消えてから、新しい値が 12 フレームで現れる。ラベルは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  ArrayRow,
  Diagram,
  HopArrow,
  Note,
  PointerArrow,
  PointerBox,
  rightTip,
} from "../components/ArrayDiagram";
import {
  bodyCamera,
  dimLines,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 12);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [5];
  if (state === 4) return [7, 8];
  if (state >= 5 && state <= 7) return [11];
  if (state === 8) return [12];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mBest", line: 5, text: "best", from: 3, to: 3 },
  { key: "mAssign", line: 8, text: "&fish[i]", from: 4, to: 4 },
  { key: "mSub", line: 11, text: "best - fish", from: 5, to: 7 },
];

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut、MARKS の key、array（fish の段）・
// box（best の箱）・address0（0x1000）・line・head（矢印）、move（矢印の先の位置。0〜2）、v0Out・v1・v1Out・v2
// （箱の中と要素の上の値）、primary（3 番目の要素の主役）、hop1・hop1Head・hop2・hop2Head（進む矢印）、bytes・
// bytesOut・count（ラベル）。codeDim（省ける）: コードの行を淡くする度合い。
export default function DiffView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const address0 = at("address0", 3);
  return (
    <Stage>
      <h1>引き算で、要素いくつ分離れているかが分かる</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="diff"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram label="best は 3 番目の要素を指し、先頭の要素から要素 2 つ分離れている">
          <ArrayRow
            t={at("array", 2)}
            primary={[0, 0, at("primary", 5)]}
            addresses={[
              { index: 0, text: "0x1000", t: address0 },
              {
                index: 1,
                text: "0x1004",
                t: pv(p, "v1", 0) * (1 - pv(p, "v1Out", 0)),
              },
              { index: 2, text: "0x1008", t: at("v2", 4) },
            ]}
          />
          <HopArrow from={0} line={at("hop1", 6)} head={at("hop1Head", 6)} />
          <HopArrow from={1} line={at("hop2", 6)} head={at("hop2Head", 6)} />
          <Note x={106} y={141} t={at("bytes", 7) * (1 - at("bytesOut", 7))}>
            8 バイト
          </Note>
          <Note x={106} y={141} t={at("count", 7)}>
            要素 2 つ分
          </Note>
          <PointerBox
            x={180}
            name="best"
            values={[
              { text: "0x1000", t: 1 - at("v0Out", 4) },
              { text: "0x1004", t: pv(p, "v1", 0) * (1 - pv(p, "v1Out", 0)) },
              { text: "0x1008", t: at("v2", 4) },
            ]}
            t={at("box", 3)}
          />
          <PointerArrow
            fromX={236}
            toX={rightTip(pv(p, "move", state >= 4 ? 2 : 0))}
            line={at("line", 3)}
            head={at("head", 3)}
          />
        </Diagram>
      </div>
      <div className="pos-right top-385">
        <div className="swap">
          <div style={inOut(at("output", 8), at("outputOut", 9))}>
            <CodeBlock block="diff-output" />
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("callout", 9))}>
              引けるのは、同じ配列の中を指すポインタ同士だけです。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
