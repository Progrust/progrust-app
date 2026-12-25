// シーン nul（終端の '\0' の分を忘れる）の見た目の部品。
//
// 左にコード nul（x 72・y 149・幅 540）、右に図（x 644・y 149・幅 491・高さ 220）。下段（x 72・y 468・幅 1063）は、
// nul-run、nul-submit、callout のどれか 1 つ。
//
// 状態:
//   1: H1「名前を複製して、名札を作る」＋ コード（z1 の「これは」）
//   2: 下段に nul-run（z2 の「hana」）
//   3: H2「正しく見えても、誤りが残っている」に替える（z2c の「しかし」）
//   4: 7 行目の strlen(name) にマーカー。図（tag、矢印、空の 4 つの箱と「確保した 4 バイト」）（z3 の「7 行目」）
//   5: 11 行目の strcpy(tag, name) にマーカー。4 つの箱に h・a・n・a が左から順に入る（z4 の「11 行目」）
//   6: 点線の箱に \0 が入り、赤い枠と「領域の外」（z4 の「領域の外」）
//   7: nul-run を nul-submit に替える（z5 の「下のように」）
//   8: 報告の 1 行目を残して 2 行目を淡くする（z6 の「1 行目」）
//   9: 報告の 2 行目を残して 1 行目を淡くする（z6 の「2 行目」）
//   10: H3「文字列には、1 バイト多く用意する」に替え、nul-submit を callout に替える（z8 の「文字数より」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コード・図・出力・callout は現れる。下段の差し替えと見出しは入れ替える。マーカーは描く。
//   読まない行は淡くする。箱の値は、左から順にずらして現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { CellValues, Figure, Label, NOTE, Row } from "../components/Boxes";
import {
  bodyCamera,
  dimLines,
  fade,
  Headings,
  inOut,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "mStrlen", line: 7, text: "strlen(name)", from: 4 },
  { key: "mStrcpy", line: 11, text: "strcpy(tag, name)", from: 5 },
];

// 図の位置。ヒープの枠の中に 4 つの箱、すぐ右の枠の外に点線の箱。
const W = 491;
const H = 220;
const CW = 60;
const CH = 56;
const CELL_X = 112;
const CELL_Y = 104;
const END_X = CELL_X + CW * 4;
const MID_Y = CELL_Y + CH / 2;
const NOTE_Y = 202;
const PTR_Y = 32;
const HEAD_X = CELL_X + CW / 2;
const HEAD_Y = CELL_Y - 2;
const CHARS = ["h", "a", "n", "a"] as const;

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・diagram・v0〜v3（文字）・outside（点線の箱）・
// run・runOut・submit・submitOut・dim1・dim2（報告の行を淡くする度合い）・callout、headIn1〜3・headOut2〜3。
export default function NulView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const dim1 = pv(p, "dim1", state === 9 ? 1 : 0);
  const dim2 = pv(p, "dim2", state === 8 ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "名前を複製して、名札を作る",
          "正しく見えても、誤りが残っている",
          "文字列には、1 バイト多く用意する",
        ]}
        from={[1, 3, 10]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={540} style={reveal(at("code", 1))}>
        <CodeBlock block="nul" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={644} y={149} width={W} style={reveal(at("diagram", 4))}>
        <Figure
          width={W}
          height={H}
          label="tag が指す 4 バイトの領域に hana が入り、終端の \0 は、領域のすぐ後ろの外の場所に書き込まれる"
        >
          <rect
            className="fill-muted"
            stroke="none"
            x={CELL_X - 20}
            y={70}
            width={END_X - CELL_X + 20}
            height={110}
            rx={20}
          />
          <text
            className="fill-muted"
            x={END_X - 16}
            y={88}
            textAnchor="end"
            dominantBaseline="central"
            style={NOTE}
          >
            ヒープ
          </text>
          <text
            className="code"
            x={4}
            y={PTR_Y}
            dominantBaseline="central"
          >
            tag
          </text>
          <rect
            className="fill-surface"
            x={44}
            y={PTR_Y - 20}
            width={40}
            height={40}
            rx={8}
          />
          <circle cx={64} cy={PTR_Y} r={2.5} strokeWidth={5} />
          <path
            d={`M 64 ${PTR_Y} C 112 ${PTR_Y} ${HEAD_X} 52 ${HEAD_X} ${HEAD_Y}`}
            strokeWidth={3}
          />
          <path
            d={`M ${HEAD_X - 8} ${HEAD_Y - 9} L ${HEAD_X} ${HEAD_Y} L ${HEAD_X + 8} ${HEAD_Y - 9}`}
            strokeWidth={3}
          />
          {CHARS.map((_, i) => (
            <rect
              key={i}
              className="fill-surface"
              x={CELL_X + i * CW}
              y={CELL_Y}
              width={CW}
              height={CH}
              rx={8}
            />
          ))}
          <Row x={CELL_X} y={CELL_Y} w={CW} h={CH} count={4} />
          {CHARS.map((c, i) => (
            <CellValues
              key={i}
              cx={CELL_X + i * CW + CW / 2}
              cy={MID_Y}
              values={[{ text: c, t: at(`v${i}`, 5) }]}
            />
          ))}
          <Label
            x={CELL_X + CW * 2}
            y={NOTE_Y}
            text="確保した 4 バイト"
            style={NOTE}
          />
          <g style={fade(at("outside", 6))}>
            <rect
              className="stroke-ng"
              strokeDasharray="8 6"
              strokeWidth={3}
              x={END_X}
              y={CELL_Y}
              width={CW}
              height={CH}
              rx={8}
            />
            <CellValues
              cx={END_X + CW / 2}
              cy={MID_Y}
              values={[{ text: "\\0" }]}
            />
            <path
              className="stroke-ng"
              d={`M ${END_X - 10} ${NOTE_Y - 7} l 14 14 M ${END_X + 4} ${NOTE_Y - 7} l -14 14`}
              strokeWidth={3}
            />
            <text
              className="fill-ng"
              x={END_X + 12}
              y={NOTE_Y}
              dominantBaseline="central"
              style={{ fontSize: 18 }}
            >
              領域の外
            </text>
          </g>
        </Figure>
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("run", 2), at("runOut", 7))}
      >
        <CodeBlock block="nul-run" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("submit", 7), at("submitOut", 10))}
      >
        <CodeBlock
          block="nul-submit"
          lines={dimLines({ 1: dim1, 2: dim2 })}
        />
      </Place>
      <Place x={72} y={468} width={1063} style={reveal(at("callout", 10))}>
        <div className="callout tip">
          文字数に、<code>'\0'</code> の分の 1 を足した大きさを用意します。
        </div>
      </Place>
    </Stage>
  );
}
