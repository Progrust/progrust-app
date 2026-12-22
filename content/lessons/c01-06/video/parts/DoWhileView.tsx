// シーン dowhile（do while と while の違い）の見た目の部品。
//
// 見出しの下、左にコード（digits。4 行目から）、右の列に、上から図、下に digits-output を置く。
// 図は上下 2 段で、上の段が do while（中の処理 → 条件）、下の段が while（条件 → 中の処理）。どちらの段も、
// もう一度繰り返すことを表す戻りの矢印を、箱の下に引く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「do while は、中の処理を 1 回は実行する」だけ（シーンの先頭）
//   2: ＋ コード（d1）
//   3: ＋ 図の上の段の名前、2 つの箱、行きの矢印（d2 の「右の図」）
//   4: 7・8 行目を残して、ほかを淡くする（d3 の「7 行目」）
//   5: 淡くしたのを戻し、9 行目の != にマーカー（d4 の「!=」）
//   6: ＋ 図の上の段の戻りの矢印と「真なら」（d4 の「もう一度」）
//   7: マーカーを消し、＋ digits-output（d5 の「1 桁」）
//   8: ＋ 図の下の段（名前、箱、行きの矢印と「真なら」、戻りの矢印の順に出す。d6 の「下の段」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -26。内容の上下の空きをそろえる）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: 図の部品が不透明度だけで現れる（12 フレーム。
//   矢印の線は 18 フレームで描く）。状態 4・5: 淡くする・戻す（8 フレーム）。状態 5: マーカーを 12 フレームで描く。
//   状態 6・8: 矢印の線を 18 フレームで描く。状態 7: 出力が現れる（16 フレーム）。
//   状態 8 の部品は、6 フレームずつずらして出す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  cameraAtY,
  dimLines,
  drawn,
  fade,
  lineRange,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = cameraAtY(-26);

export const CODE_LINES = lineRange(4, 10);

export function codeKeep(state: number): number[] | undefined {
  return state === 4 ? [7, 8] : undefined;
}

// 図の寸法。2 つの段は同じ形で、下の段は LOWER_Y だけ下にずらす。
const W = 431;
const H = 254;
const LOWER_Y = 140;
const BOX_W = 150;
const BOX_H = 56;
const BOX_Y = 28;
const MID_Y = BOX_Y + BOX_H / 2;
const LEFT_X = 1;
const RIGHT_X = W - BOX_W - 1;
const LEFT_CX = LEFT_X + BOX_W / 2;
const RIGHT_CX = RIGHT_X + BOX_W / 2;
// 行きの矢印の始まりと先。
const GO_FROM = LEFT_X + BOX_W + 6;
const GO_TO = RIGHT_X - 6;
// 戻りの矢印の始まり（右の箱の下）と先（左の箱の下）。
const BACK_FROM = BOX_Y + BOX_H;
const BACK_TO = BOX_Y + BOX_H + 6;
const BACK_CTRL = BOX_Y + BOX_H + 36;

// 図の中の 18px の補足。
const NOTE = { fontSize: 18, fontWeight: 500 } as const;

function Box({ x, kind }: { x: number; kind: "body" | "cond" }) {
  const body = kind === "body";
  return (
    <>
      <rect
        className={body ? "fill-accent stroke-accent" : undefined}
        x={x}
        y={BOX_Y}
        width={BOX_W}
        height={BOX_H}
        rx={12}
      />
      <text
        className={body ? "fill-accent" : undefined}
        x={x + BOX_W / 2}
        y={MID_Y}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {body ? "中の処理" : "条件"}
      </text>
    </>
  );
}

// 行きの矢印。line は線、head は矢じりの進み具合。
function GoArrow({ line, head }: { line: number; head: number }) {
  return (
    <>
      <path
        d={`M ${GO_FROM} ${MID_Y} H ${GO_TO}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M ${GO_TO - 8} ${MID_Y - 8} L ${GO_TO} ${MID_Y} L ${GO_TO - 8} ${MID_Y + 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </>
  );
}

// 戻りの矢印。右の箱の下から、左の箱の下へ戻る。
function BackArrow({ line, head }: { line: number; head: number }) {
  return (
    <>
      <path
        d={`M ${RIGHT_CX} ${BACK_FROM} C ${RIGHT_CX} ${BACK_CTRL}, ${LEFT_CX} ${BACK_CTRL}, ${LEFT_CX} ${BACK_TO}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M ${LEFT_CX - 8} ${BACK_TO + 8} L ${LEFT_CX} ${BACK_TO} L ${LEFT_CX + 8} ${BACK_TO + 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </>
  );
}

// p（省ける）: 動きの進み具合。キーは code・output（現れる）、mark（マーカー）。
// 図の上の段: upper（名前と箱）・upperLine・upperHead（行きの矢印）・backLine・backHead・backLabel（戻りの矢印）。
// 図の下の段: lowerName・lowerBoxes・lowerLine・lowerHead・lowerLabel・lowerBackLine・lowerBackHead。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function DoWhileView({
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
      <h1>do while は、中の処理を 1 回は実行する</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="digits"
          marks={
            state === 5 || state === 6
              ? [{ line: 9, text: "!=", progress: pv(p, "mark", 1) }]
              : []
          }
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
            aria-label="do while は中の処理の後に条件を調べ、while は条件を調べてから中の処理を実行する"
          >
            <g style={fade(at("upper", 3))}>
              <text className="code" x={0} y={12} dominantBaseline="central">
                do while
              </text>
              <Box x={LEFT_X} kind="body" />
              <Box x={RIGHT_X} kind="cond" />
            </g>
            <GoArrow line={at("upperLine", 3)} head={at("upperHead", 3)} />
            <BackArrow line={at("backLine", 6)} head={at("backHead", 6)} />
            <text
              x={W / 2}
              y={BOX_Y + BOX_H + 12}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...NOTE, ...fade(at("backLabel", 6)) }}
            >
              真なら
            </text>

            <g transform={`translate(0 ${LOWER_Y})`}>
              <text
                className="code"
                x={0}
                y={12}
                dominantBaseline="central"
                style={fade(at("lowerName", 8))}
              >
                while
              </text>
              <g style={fade(at("lowerBoxes", 8))}>
                <Box x={LEFT_X} kind="cond" />
                <Box x={RIGHT_X} kind="body" />
              </g>
              <GoArrow line={at("lowerLine", 8)} head={at("lowerHead", 8)} />
              <text
                x={W / 2}
                y={MID_Y - 18}
                textAnchor="middle"
                dominantBaseline="central"
                style={{ ...NOTE, ...fade(at("lowerLabel", 8)) }}
              >
                真なら
              </text>
              <BackArrow
                line={at("lowerBackLine", 8)}
                head={at("lowerBackHead", 8)}
              />
            </g>
          </svg>
        </figure>
        <div style={reveal(at("output", 7))}>
          <CodeBlock block="digits-output" />
        </div>
      </div>
    </Stage>
  );
}
