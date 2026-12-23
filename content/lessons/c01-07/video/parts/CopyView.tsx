// シーン copy（引数は値のコピー）の見た目の部品。
//
// 見出しの下、左にコード（copy。3 行目から）、右の列に、上に図（幅 431・高さ 270）、下に copy-output と callout
// （同じ位置で入れ替える）を置く。図は、上の箱が main の count（補助の箱。値 2 のまま、最後まで変わらない）、
// 下の箱が add_ticket の count（主役の箱。値が 2 から 3 に変わる）で、上から下への矢印が値のコピーを表す。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「引数には、値のコピーが渡る」だけ（シーンの先頭）
//   2: ＋ コード（c1）
//   3: 9 行目の count = 2 にマーカー。図の上の箱が現れる。9・10 行目を残して、ほかを淡くする（c2 の「2 を」）
//   4: 前のマーカーを消し、10 行目の add_ticket(count) にマーカー（c2 の「10 行目」）
//   5: 矢印を引き、「値のコピー」（c3 の「コピー」）と、下の箱（値 2。c3 の「add_ticket」）が現れる
//   6: 前のマーカーを消し、4 行目の count + 1 にマーカー。3・4 行目を残す（c4 の「4 行目」）。下の箱の値を
//      3 に入れ替え、「3 に変わる」を出す（c4 の「3 に」）
//   7: 図の上の箱の横に「2 のまま」（c4 の「2 のまま」）
//   8: マーカーを消し、5 行目と 11 行目を残す。＋ copy-output（c5 の「関数の中では」）
//   9: 淡くしたのを戻し、copy-output を callout に入れ替える（c6 の「戻り値で」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・6・8・9: 淡くする・戻す（8 フレーム）。
//   状態 3・4・6: マーカーを 12 フレームで描き、消すときは 8 フレーム。
//   図の部品は、不透明度だけで現れる（12 フレーム）。状態 5: 矢印の線を 18 フレームで描き、矢じりは 14 フレーム後
//   から 6 フレーム。状態 6: 下の箱の値は、消える 8 フレームの後に、3 が現れる（16 フレーム）。
//   状態 8: 出力が現れる（16 フレーム）。状態 9: 出力が 8 フレームで消えてから、同じ位置に callout が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BODY_CAMERA,
  dimLines,
  drawn,
  fade,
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

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 5) return [9, 10];
  if (state === 6 || state === 7) return [3, 4];
  if (state === 8) return [5, 11];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "markTwo", line: 9, text: "count = 2", from: 3, to: 3 },
  { key: "markPass", line: 10, text: "add_ticket(count)", from: 4, to: 5 },
  { key: "markAdd", line: 4, text: "count + 1", from: 6, to: 7 },
];

// 図の寸法。箱の名前は左から 28、値は右から 24。矢印は、上の箱の下の辺から、下の箱の手前 8 まで。
const W = 431;
const H = 270;
const BOX_X = 1;
const BOX_W = 310;
const BOX_H = 72;
const UPPER_Y = 1;
const LOWER_Y = 198;
const NAME_X = BOX_X + 28;
const VALUE_X = BOX_X + BOX_W - 24;
const NOTE_X = BOX_X + BOX_W + 10;
const ARROW_X = BOX_X + BOX_W / 2;
const ARROW_FROM = UPPER_Y + BOX_H;
const ARROW_TO = LOWER_Y - 8;
const ARROW_HEAD = 10;

// 図の中の 18px の補足。
const NOTE = { fontSize: 18, fontWeight: 500 } as const;

// 箱の中の文字の色のクラス。補助の箱（fill-accent）と、主役の箱（fill-primary）の上に置くもの。
type Ink = "fill-accent" | "fill-on";

// 箱の名前（「main の count」の形）。名前はコードの書体にする。
// アプリの表示エンジン（WebKit）は、dominantBaseline を text から tspan に引き継がないので、tspan にも付ける。
function Name({ fn, y, ink }: { fn: string; y: number; ink: Ink }) {
  return (
    <text className={ink} x={NAME_X} y={y} dominantBaseline="central">
      <tspan className="code" dominantBaseline="central">
        {fn}
      </tspan>{" "}
      の{" "}
      <tspan className="code" dominantBaseline="central">
        count
      </tspan>
    </text>
  );
}

function Value({
  value,
  y,
  ink,
  t = 1,
}: {
  value: string;
  y: number;
  ink: Ink;
  t?: number;
}) {
  return (
    <text
      className={`code ${ink}`}
      x={VALUE_X}
      y={y}
      textAnchor="end"
      dominantBaseline="central"
      style={fade(t)}
    >
      {value}
    </text>
  );
}

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key（マーカー）。
// 図: upper（上の箱）・line・head（矢印）・copyLabel（値のコピー）・lower（下の箱）・oldOut（下の箱の 2 が消える）・
// newIn（下の箱の 3）・changed（3 に変わる）・kept（2 のまま）。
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
  const upperMid = UPPER_Y + BOX_H / 2;
  const lowerMid = LOWER_Y + BOX_H / 2;
  return (
    <Stage>
      <h1>引数には、値のコピーが渡る</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="copy"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="main の count の値 2 がコピーされて add_ticket の count に入り、add_ticket の count だけが 3 に変わる"
          >
            <g style={fade(at("upper", 3))}>
              <rect
                className="fill-accent stroke-accent"
                x={BOX_X}
                y={UPPER_Y}
                width={BOX_W}
                height={BOX_H}
                rx={12}
              />
              <Name fn="main" y={upperMid} ink="fill-accent" />
              <Value value="2" y={upperMid} ink="fill-accent" />
            </g>
            <path
              className="stroke-accent"
              d={`M ${ARROW_X} ${ARROW_FROM} V ${ARROW_TO}`}
              strokeWidth={3}
              {...drawn(at("line", 5))}
            />
            <path
              className="stroke-accent"
              d={`M ${ARROW_X - ARROW_HEAD} ${ARROW_TO - ARROW_HEAD} L ${ARROW_X} ${ARROW_TO} L ${ARROW_X + ARROW_HEAD} ${ARROW_TO - ARROW_HEAD}`}
              strokeWidth={3}
              style={fade(at("head", 5))}
            />
            <text
              className="fill-accent"
              x={ARROW_X + 16}
              y={(ARROW_FROM + ARROW_TO) / 2}
              dominantBaseline="central"
              style={{ ...NOTE, ...fade(at("copyLabel", 5)) }}
            >
              値のコピー
            </text>
            <g style={fade(at("lower", 5))}>
              <rect
                className="fill-primary"
                stroke="none"
                x={BOX_X}
                y={LOWER_Y}
                width={BOX_W}
                height={BOX_H}
                rx={12}
              />
              <Name fn="add_ticket" y={lowerMid} ink="fill-on" />
              <Value value="2" y={lowerMid} ink="fill-on" t={1 - at("oldOut", 6)} />
              <Value value="3" y={lowerMid} ink="fill-on" t={at("newIn", 6)} />
            </g>
            <text
              x={NOTE_X}
              y={upperMid}
              dominantBaseline="central"
              style={{ ...NOTE, ...fade(at("kept", 7)) }}
            >
              2 のまま
            </text>
            <text
              x={NOTE_X}
              y={lowerMid}
              dominantBaseline="central"
              style={{ ...NOTE, ...fade(at("changed", 6)) }}
            >
              3 に変わる
            </text>
          </svg>
        </figure>
        <div className="swap">
          <div style={inOut(at("output", 8), at("outputOut", 9))}>
            <CodeBlock block="copy-output" />
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("callout", 9))}>
              関数の中で変えた値は、
              <br />
              戻り値で返します。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
