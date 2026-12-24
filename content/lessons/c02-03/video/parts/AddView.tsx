// シーン add（ポインタの足し算と添字）の見た目の部品。
//
// 左にコード（walk。name と同じ位置）と、その下（y 436）の callout（info → warn）。右の列に図（name の状態 5 の図
// から始める）と、図の下（y 385）の walk-output。callout と walk-output は、同時には映さない。
//
// 状態:
//   1: 見出し 1「1 を足すと、次の要素へ進む」、コード、図（配列、先頭の要素の 0x1000 と主役、p の箱と矢印）
//   2: 7 行目を残して淡くし、p + 1 にマーカー（a1 の「7 行目」）
//   3: 2 番目の要素への進む矢印と、ラベル「4 バイト」（a2 の「次の要素」と「4 バイト」）
//   4: 2 番目の要素の上に 0x1004、主役を 2 番目の要素へ（a3 の「0x1004 です」と「2 番目の要素」）
//   5: 8 行目を残し、p[2] にマーカー。ラベルと主役を消す。callout（info）。3 番目の要素への進む矢印と主役
//      （a4。行は「8 行目」、callout は「同じ意味」、矢印は「2 つ進んだ」、主役は「31」）
//   6: 淡くしたのを戻し、マーカーを消す（a5 の文頭）。進む矢印を消し、添字 0〜4、見出し 2「添字は、先頭から進む数を
//      表す」（a5 の「添字は」）
//   7: callout を消し、消え終わってから walk-output（a6 の文頭）
//   8: walk-output と主役を消し（a7 の文頭）、矢印の先が 2 番目の要素へ移り、箱の中が 0x1004 になる（「次の要素へ」）。
//      callout（warn）fish++ はコンパイルエラー（「fish は配列」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、消すときは 8 フレーム。進む矢印と矢印は線を 18 フレームで描く。矢印の先の移動は
//   30 フレーム（根元の箱は動かさない）。値は、古い値が 8 フレームで消えてから、新しい値が 12 フレームで現れる。
//   見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  ArrayRow,
  Diagram,
  HopArrow,
  LEFT_FROM,
  leftTip,
  Note,
  PointerArrow,
  PointerBox,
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
  SwapHeading,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 8);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 2 && state <= 4) return [7];
  if (state === 5) return [8];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mPlus", line: 7, text: "p + 1", from: 2, to: 4 },
  { key: "mIndex", line: 8, text: "p[2]", from: 5, to: 5 },
];

// p（省ける）: 動きの進み具合。キーは MARKS の key、hop1・hop1Head・hop2・hop2Head（進む矢印）、hopsOut（進む矢印が
// 消える）、bytes・bytesOut（4 バイト）、address（0x1004）、primary1〜3（要素の主役の現れ具合）、info・infoOut・warn
// （callout）、index（添字）、headOut・headIn（見出し）、output・outputOut、move（矢印の先の位置。0〜1）、oldValue・
// newValue（箱の中の値）。codeDim（省ける）: コードの行を淡くする度合い。
export default function AddView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const hops = 1 - at("hopsOut", 6);
  return (
    <Stage>
      <SwapHeading
        first="1 を足すと、次の要素へ進む"
        second="添字は、先頭から進む数を表す"
        outT={at("headOut", 6)}
        inT={at("headIn", 6)}
      />
      <div className="pos-code">
        <CodeBlock
          block="walk"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram label="p から要素 1 つ分進むと 2 番目の要素、2 つ分進むと 3 番目の要素に着く">
          <ArrayRow
            primary={[
              pv(p, "primary1", state <= 3 ? 1 : 0),
              pv(p, "primary2", state === 4 ? 1 : 0),
              pv(p, "primary3", state >= 5 && state <= 7 ? 1 : 0),
            ]}
            addresses={[
              { index: 0, text: "0x1000" },
              { index: 1, text: "0x1004", t: at("address", 4) },
            ]}
            indexT={at("index", 6)}
          />
          <HopArrow
            from={0}
            line={at("hop1", 3)}
            head={at("hop1Head", 3)}
            t={hops}
          />
          <HopArrow
            from={1}
            line={at("hop2", 5)}
            head={at("hop2Head", 5)}
            t={hops}
          />
          <Note
            x={142}
            y={128}
            anchor="start"
            t={at("bytes", 3) * (1 - at("bytesOut", 5))}
          >
            4 バイト
          </Note>
          <PointerBox
            name="p"
            values={[
              { text: "0x1000", t: 1 - at("oldValue", 8) },
              { text: "0x1004", t: at("newValue", 8) },
            ]}
          />
          <PointerArrow fromX={LEFT_FROM} toX={leftTip(at("move", 8))} />
        </Diagram>
      </div>
      <div className="pos-right top-385">
        <div style={inOut(at("output", 7), at("outputOut", 8))}>
          <CodeBlock block="walk-output" />
        </div>
      </div>
      <div className="pos-under-code">
        <div className="swap">
          <div style={inOut(at("info", 5), at("infoOut", 7))}>
            <div className="callout info">
              <code>p[i]</code> は、<code>*(p + i)</code> と同じ意味です。
            </div>
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("warn", 8))}>
              <code>fish++</code> は、コンパイルエラーになります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
