// シーン neighbor（隣の変数が書き換わる）の見た目の部品。
//
// 左にコード neighbor（x 72・y 149・幅 510）、右に図（x 614・y 149・幅 521）。下段（x 72・y 436・幅 1063）は、
// neighbor-run、callout、neighbor-submit のどれか 1 つ。
//
// 状態:
//   1: H1「赤組の玉の数を、0 に戻す」＋ コード（n1 の「これは」）
//   2: 9 行目の white[0] にマーカー（n2 の「9 行目」）
//   3: ＋ neighbor-run。H2「赤組を戻すと、白組まで変わった」に替える（n2 の「0 になりました」）
//   4: 6 行目の <= にマーカー。white[0] のマーカーを消す（n4 の「<=」）
//   5: 7 行目の red[i] にマーカー（n4 の「7 行目」）
//   6: ＋ 図（red と white の 8 つの箱、添字 0〜3。white の最初の箱は 8）（n5 の「右の図」）
//   7: 添字 4 が現れ、white の最初の箱を赤い枠で囲む。値が 8 から 0 に変わる（n5 の「red[4] に当たる」）
//   8: H3「配列の外への書き込みは、止まらない」。neighbor-run を callout に替える（n6 の「止めてくれません」）
//   9: callout を neighbor-submit に替える（n7 の「下のように」）
//   10: H4「要素数が 4 なら、最後の添字は 3」。7 行目のマーカーを消し（6 行目の <= は残す）、図の添字 3 の箱を
//       章カラーの枠で囲む（n9 の「最後の添字」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コード・図・出力・callout は現れる。下段の差し替えと見出しは入れ替える。マーカーは描く。
//   箱の値の入れ替わりは、その場で前の値が消えてから、次の値が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  CellValues,
  Figure,
  Label,
  NOTE,
  Outline,
  Row,
} from "../components/Boxes";
import {
  bodyCamera,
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
  { key: "mWhite", line: 9, text: "white[0]", from: 2, to: 3 },
  { key: "mLe", line: 6, text: "<=", from: 4 },
  { key: "mRed", line: 7, text: "red[i]", from: 5, to: 9 },
];

// 図の位置。8 つの箱を、すき間なく横に並べる。
const W = 521;
const H = 200;
const CW = 60;
const CH = 60;
const X0 = (W - CW * 8) / 2;
const NAME_Y = 46;
const CELL_Y = 68;
const INDEX_Y = CELL_Y + CH + 22;

const RED = ["0", "0", "0", "0"] as const;
const WHITE = ["8", "5", "9", "7"] as const;

const centerX = (i: number) => X0 + i * CW + CW / 2;

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・diagram・four（添字 4 と赤い枠）・oldOut（8 が消える）・
// newIn（0 が現れる）・last（添字 3 の枠）・run・runOut・callout・calloutOut・submit、headIn1〜4・headOut2〜4。
export default function NeighborView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const four = at("four", 7);
  const white0 = [
    { text: "8", t: 1 - at("oldOut", 7) },
    { text: "0", t: at("newIn", 7) },
  ];
  return (
    <Stage>
      <Headings
        texts={[
          "赤組の玉の数を、0 に戻す",
          "赤組を戻すと、白組まで変わった",
          "配列の外への書き込みは、止まらない",
          "要素数が 4 なら、最後の添字は 3",
        ]}
        from={[1, 3, 8, 10]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={510} style={reveal(at("code", 1))}>
        <CodeBlock block="neighbor" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={614} y={149} width={W} style={reveal(at("diagram", 6))}>
        <Figure
          width={W}
          height={H}
          label="配列 red の 4 つの箱のすぐ後ろに、配列 white の 4 つの箱が続く。red の添字 4 に当たる場所は、white の最初の箱である"
        >
          <Label x={X0 + CW * 2} y={NAME_Y} text="red" code />
          <Label x={X0 + CW * 6} y={NAME_Y} text="white" code />
          <Row x={X0} y={CELL_Y} w={CW} h={CH} count={8} />
          <path
            d={`M ${X0 + CW * 4} ${CELL_Y - 12} L ${X0 + CW * 4} ${CELL_Y + CH + 12}`}
            strokeWidth={5}
          />
          {[...RED, ...WHITE].map((v, i) => (
            <CellValues
              key={i}
              cx={centerX(i)}
              cy={CELL_Y + CH / 2}
              values={i === 4 ? white0 : [{ text: v }]}
            />
          ))}
          {RED.map((_, i) => (
            <Label
              key={i}
              x={centerX(i)}
              y={INDEX_Y}
              text={String(i)}
              code
              className="fill-muted"
              style={NOTE}
            />
          ))}
          <Outline
            x={X0 + CW * 4}
            y={CELL_Y}
            width={CW}
            height={CH}
            kind="ng"
            t={four}
          />
          <g style={fade(four)}>
            <Label
              x={centerX(4)}
              y={INDEX_Y}
              text="4"
              code
              className="fill-ng"
            />
          </g>
          <Outline
            x={X0 + CW * 3}
            y={CELL_Y}
            width={CW}
            height={CH}
            kind="primary"
            t={at("last", 10)}
          />
        </Figure>
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("run", 3), at("runOut", 8))}
      >
        <CodeBlock block="neighbor-run" />
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("callout", 8), at("calloutOut", 9))}
      >
        <div className="callout warn">範囲の外の添字でも、C は止めません。</div>
      </Place>
      <Place x={72} y={436} width={1063} style={reveal(at("submit", 9))}>
        <CodeBlock block="neighbor-submit" />
      </Place>
    </Stage>
  );
}
