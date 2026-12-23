// シーン func（関数に構造体を渡す）の見た目の部品。
//
// 見出しの下、左にコード（func。8 行目から。幅 600）、右の列（幅 431）に、上に図、下（y 435）に func-output と
// callout A・B（同じ位置で入れ替える）を置く。図は、上の段が main の mint の枠、下の段が grow の p の枠で、上から
// 下へ「コピー」の矢印を引く。枠の右に、height の段の高さで「12 のまま」「15 に変わる」を置く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「関数にも、コピーが渡る」だけ（シーンの先頭）
//   2: ＋ コード（f1 の「これは」）
//   3: 14・15 行目を残して淡くし、上の枠（Mint・12）を出す。15 行目の grow(mint) にマーカー（f2 の「15 行目」、
//      マーカーは「mint を」）
//   4: 矢印と「コピー」、続けて下の枠（Mint・12）を出す（f3 の 1 つ目の「コピー」、枠は「grow の p」）
//   5: 8〜9 行目を残し、マーカーを 9 行目の p.height + 3 に変える。下の枠の 12 を 15 に入れ替え、その段を主役に
//      して「15 に変わる」を出す。続けて、上の枠の横に「12 のまま」（f4 の「9 行目」「15 に」「12 のまま」）
//   6: マーカーを消し、10・16 行目を残す。func-output を出す（f5 の「実行した結果」）
//   7: 淡くしたのを戻し、出力を callout A に入れ替える。両方の枠の name の段を淡い塗りにする（f6 の
//      「メンバーの配列」）
//   8: 塗りを消し、見出し 2「変えた構造体は、戻り値で返す」に替える（f7 の文頭）。callout B に入れ替える
//      （「戻り値で返して」。f8 では変えない）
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
import {
  BOX_H,
  BoxValue,
  CopyArrow,
  NOTE,
  StructBox,
} from "../components/StructBox";

export const states = 8;

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(8, 18);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [14, 15];
  if (state === 5) return [8, 9];
  if (state === 6) return [10, 16];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mCall", line: 15, text: "grow(mint)", from: 3, to: 4 },
  { key: "mAdd", line: 9, text: "p.height + 3", from: 5, to: 5 },
];

// 図の寸法。
const W = 431;
const H = 262;
const BOX_X = 2;
const BOX_W = 310;
const MINT_Y = 28;
const P_Y = 166;
const ARROW_X = 230;
const NOTE_X = 322;
// height の段の中央（枠の上端から）。
const HEIGHT_MID = 66;

// p（省ける）: 動きの進み具合。キーは code・output・calloutA・calloutB（現れる）、outputOut・calloutAOut（消える）、
// MARKS の key（マーカー）、headOut・headIn（見出し）。図: mint（上の枠）・line・head（矢印）・param（下の枠）・
// changed（12 → 15）・primary（主役）・grown（「15 に変わる」）・kept（「12 のまま」）・fill（name の段の塗り）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function FuncView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const fill = pv(p, "fill", state === 7 ? 1 : 0);
  const changed = at("changed", 5);
  return (
    <Stage>
      <SwapHeading
        first="関数にも、コピーが渡る"
        second="変えた構造体は、戻り値で返す"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code code-600" style={reveal(at("code", 2))}>
        <CodeBlock
          block="func"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right right-431">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="main の mint がまるごとコピーされて grow の p になり、p の height だけが 15 に変わる"
          >
            <g style={fade(at("mint", 3))}>
              <StructBox
                x={BOX_X}
                y={MINT_Y}
                w={BOX_W}
                label={
                  <>
                    <tspan className="code" dominantBaseline="central">main</tspan> の{" "}
                    <tspan className="code" dominantBaseline="central">mint</tspan>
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
            <text
              x={NOTE_X}
              y={MINT_Y + HEIGHT_MID}
              dominantBaseline="central"
              style={{ ...NOTE, ...fade(at("kept", 5)) }}
            >
              12 のまま
            </text>
            <CopyArrow
              x={ARROW_X}
              from={MINT_Y + BOX_H + 2}
              to={P_Y - 4}
              line={at("line", 4)}
              head={at("head", 4)}
            />
            <g style={fade(at("param", 4))}>
              <StructBox
                x={BOX_X}
                y={P_Y}
                w={BOX_W}
                label={
                  <>
                    <tspan className="code" dominantBaseline="central">grow</tspan> の{" "}
                    <tspan className="code" dominantBaseline="central">p</tspan>
                  </>
                }
                fill={fill}
                primary={changed}
                values={[
                  (cx, cy) => (
                    <BoxValue x={cx} y={cy}>
                      Mint
                    </BoxValue>
                  ),
                  (cx, cy) => (
                    <>
                      <BoxValue x={cx} y={cy} t={1 - changed}>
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
            <text
              x={NOTE_X}
              y={P_Y + HEIGHT_MID}
              dominantBaseline="central"
              style={{ ...NOTE, ...fade(at("grown", 5)) }}
            >
              15 に変わる
            </text>
          </svg>
        </figure>
      </div>
      <div className="pos-right right-431 top-435">
        <div className="swap">
          <div style={inOut(at("output", 6), at("outputOut", 7))}>
            <CodeBlock block="func-output" />
          </div>
          <div className="swap-over">
            <div
              className="callout tip"
              style={inOut(at("calloutA", 7), at("calloutAOut", 8))}
            >
              メンバーになっている配列も、
              <br />
              要素ごとコピーされます。
            </div>
          </div>
          <div className="swap-over">
            <div className="callout info" style={reveal(at("calloutB", 8))}>
              戻り値で返して、
              <br />
              呼び出し元で代入します。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
