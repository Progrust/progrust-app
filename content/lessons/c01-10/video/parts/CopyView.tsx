// シーン copy（代入とコピー）の見た目の部品。
//
// 見出しの下、左にコード（copy。8 行目から。幅 690）、その下（y 500）に callout A・B（同じ位置で入れ替える）。
// 右の列（幅 341）に、上に図、下（y 435）に copy-output を置く。図は、上の段が old の枠、下の段が now の枠で、
// 上から下へ「コピー」の矢印を引く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「メンバーは、まるごとコピーされる」だけ（シーンの先頭）
//   2: ＋ コード（c1 の「これは」）
//   3: 9・10 行目を残して淡くし、上の枠（Mint・12）を出す（c2 の「9 行目」）
//   4: 10 行目の old にマーカー。下の枠を、値の無い空の枠で出す（c2 の「10 行目」、枠は「now を」）
//   5: 矢印と「コピー」を出し、下の枠に Mint、12 を上の段から順に入れる（c3 の「まるごと」）
//   6: マーカーを消し、両方の枠の name の段を淡い塗りにする。callout A を出す（c4 の「構造体のメンバー」）
//   7: 見出し 2「コピーした後は、別々の値になる」に替え、塗りと callout A を消す（c5 の文頭）。11 行目を残して
//      now.height にマーカー（c5b の「11 行目」）。下の枠の 12 を 15 に入れ替え、その段を主役にする（「15 に」）
//   8: マーカーを消し、12・13 行目を残す。copy-output を出す（c6 の「実行した結果」。c7 では変えない）
//   9: 出力を消し、淡くしたのを戻して、callout B を出す（c8 の「値そのもの」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、消すときは 8 フレーム。図の部品と値は、不透明度だけで現れる（12 フレーム）。矢印は 18 フレームで描き、
//   矢じりは 14 フレーム後から 6 フレーム。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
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
import { BOX_H, BoxValue, CopyArrow, StructBox } from "../components/StructBox";

export const states = 9;

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(8, 15);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 6) return [9, 10];
  if (state === 7) return [11];
  if (state === 8) return [12, 13];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mOld", line: 10, text: "old", from: 4, to: 5 },
  { key: "mHeight", line: 11, text: "now.height", from: 7, to: 7 },
];

// 図の寸法。
const W = 337;
const H = 262;
const BOX_X = 2;
const BOX_W = 333;
const OLD_Y = 28;
const NOW_Y = 166;
const ARROW_X = 230;

// p（省ける）: 動きの進み具合。キーは code・calloutA・output・calloutB（現れる）、calloutAOut・outputOut（消える）、
// MARKS の key（マーカー）、headOut・headIn（見出し）。図: old（上の枠）・now（下の枠）・line・head（矢印）・
// mint・height（下の枠の値）・fill（name の段の塗り）・changed（12 → 15）・primary（主役）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function CopyView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const fill = pv(p, "fill", state === 6 ? 1 : 0);
  const changed = at("changed", 7);
  return (
    <Stage>
      <SwapHeading
        first="メンバーは、まるごとコピーされる"
        second="コピーした後は、別々の値になる"
        outT={at("headOut", 7)}
        inT={at("headIn", 7)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="copy"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-foot foot-copy">
        <div className="swap">
          <div
            className="callout tip"
            style={inOut(at("calloutA", 6), at("calloutAOut", 7))}
          >
            メンバーになっている配列も、要素ごとコピーされます。
          </div>
          <div className="swap-over">
            <div className="callout info" style={reveal(at("calloutB", 9))}>
              C の構造体は、値そのものがコピーされます。
            </div>
          </div>
        </div>
      </div>
      <div className="pos-right">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="old のメンバーがまるごと now にコピーされ、now の height だけが 15 に変わる。old の height は 12 のまま"
          >
            <g style={fade(at("old", 3))}>
              <StructBox
                x={BOX_X}
                y={OLD_Y}
                w={BOX_W}
                label={
                  <>
                    <tspan className="code" dominantBaseline="central">old</tspan>（昨日）
                  </>
                }
                fill={fill}
                values={[
                  (cx, cy) => (
                    <BoxValue x={cx} y={cy}>
                      Mint
                    </BoxValue>
                  ),
                  (cx, cy) => (
                    <BoxValue x={cx} y={cy}>
                      12
                    </BoxValue>
                  ),
                ]}
              />
            </g>
            <CopyArrow
              x={ARROW_X}
              from={OLD_Y + BOX_H + 2}
              to={NOW_Y - 4}
              line={at("line", 5)}
              head={at("head", 5)}
            />
            <g style={fade(at("now", 4))}>
              <StructBox
                x={BOX_X}
                y={NOW_Y}
                w={BOX_W}
                label={
                  <>
                    <tspan className="code" dominantBaseline="central">now</tspan>（今日）
                  </>
                }
                fill={fill}
                primary={changed}
                values={[
                  (cx, cy) => (
                    <BoxValue x={cx} y={cy} t={at("mint", 5)}>
                      Mint
                    </BoxValue>
                  ),
                  (cx, cy) => (
                    <>
                      <BoxValue x={cx} y={cy} t={at("height", 5) * (1 - changed)}>
                        12
                      </BoxValue>
                      <BoxValue x={cx} y={cy} t={changed}>
                        15
                      </BoxValue>
                    </>
                  ),
                ]}
              />
            </g>
          </svg>
        </figure>
      </div>
      <div
        className="pos-right top-435"
        style={inOut(at("output", 8), at("outputOut", 9))}
      >
        <CodeBlock block="copy-output" />
      </div>
    </Stage>
  );
}
