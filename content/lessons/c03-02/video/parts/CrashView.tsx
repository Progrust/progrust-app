// シーン crash（離れたところで異常終了する）の見た目の部品。
//
// 左にコード crash（x 72・y 149・幅 540。for の行が 37 字あるので、幅 540）、右に図（x 644・y 149・幅 491）。
// 下段（x 72・y 468・幅 1063）は、crash-run、callout、crash-submit のどれか 1 つ。
//
// 状態:
//   1: H1「赤組の玉の数を、0 に戻す」＋ コード（c1 の「次も」）
//   2: H2「要素数の代わりに、バイト数で繰り返した」に替える。6 行目の sizeof(red) にマーカー（c1 の「sizeof(red)」）
//   3: 8 行目の red[i] と、7 行目の count にマーカー（c2 の「8 行目」）
//   4: 図の上の段（red と white。どちらも 0）と補足（c3 の「白組の配列」）
//   5: 図の下の段（赤い枠の、点線の箱）と、上の段からの線（c3 の「さらに先」）
//   6: 下段に crash-run（c4 の「SIGABRT」）
//   7: 図に印の丸とラベル（c6 の「印が置かれて」）
//   8: H3「止まった場所は、はみ出した行ではない」に替える。コードは 8 行目のマーカーだけ残す。下段は crash-run の
//      まま（c7 の「8 行目」）
//   9: crash-run を callout に替える（c7 の「異常終了したとき」）
//   10: callout を crash-submit に替える（c8 の「下のように」）
//   11: 6 行目の sizeof(red) にも、もう一度マーカー（c9 の「6 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コード・図・出力・callout は現れる。下段の差し替えと見出しは入れ替える。マーカーは描く。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  CellValues,
  Figure,
  Label,
  NOTE,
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

export const states = 11;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "mSize", line: 6, text: "sizeof(red)", from: 2, to: 7 },
  { key: "mSizeAgain", line: 6, text: "sizeof(red)", from: 11 },
  { key: "mCount", line: 7, text: "count", from: 3, to: 7 },
  { key: "mRed", line: 8, text: "red[i]", from: 3 },
];

// 図の位置。上の段は neighbor と同じ 8 つの箱、下の段は、その先の 8 つの箱。
const W = 491;
const H = 268;
const CW = 54;
const CH = 52;
const X0 = (W - CW * 8) / 2;
const RIGHT = X0 + CW * 8;
const NAME_Y = 14;
const TOP_Y = 30;
const TOP_MID = TOP_Y + CH / 2;
const TURN_Y = 112;
const FAR_NAME_Y = 134;
const FAR_Y = 150;
const FAR_MID = FAR_Y + CH / 2;
// 印の箱（下の段の右のほうの 1 つ。だいたいの位置）。
const MARK_X = X0 + CW * 6 + CW / 2;

// 上の段の右端から、下の段の左端への細い線。
const LINK = [
  `M ${RIGHT} ${TOP_MID}`,
  `H ${RIGHT + 4}`,
  `Q ${RIGHT + 18} ${TOP_MID} ${RIGHT + 18} ${TOP_MID + 14}`,
  `V ${TURN_Y - 14}`,
  `Q ${RIGHT + 18} ${TURN_Y} ${RIGHT + 4} ${TURN_Y}`,
  `H 26`,
  `Q 12 ${TURN_Y} 12 ${TURN_Y + 14}`,
  `V ${FAR_MID - 14}`,
  `Q 12 ${FAR_MID} 26 ${FAR_MID}`,
  `H ${X0}`,
].join(" ");

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・top（上の段と補足）・far（下の段）・stamp（印）・
// run・runOut・callout・calloutOut・submit、headIn1〜3・headOut2〜3。
export default function CrashView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "赤組の玉の数を、0 に戻す",
          "要素数の代わりに、バイト数で繰り返した",
          "止まった場所は、はみ出した行ではない",
        ]}
        from={[1, 2, 8]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={540} style={reveal(at("code", 1))}>
        <CodeBlock block="crash" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={644} y={149} width={W}>
        <Figure
          width={W}
          height={H}
          label="red と white の 8 つの箱の、さらに先の 8 つの箱まで書き込まれ、その中にある印も書き換わった"
        >
          <g style={fade(at("top", 4))}>
            <Label x={X0 + CW * 2} y={NAME_Y} text="red" code />
            <Label x={X0 + CW * 6} y={NAME_Y} text="white" code />
            <Row x={X0} y={TOP_Y} w={CW} h={CH} count={8} />
            <path
              d={`M ${X0 + CW * 4} ${TOP_Y - 8} L ${X0 + CW * 4} ${TOP_Y + CH + 8}`}
              strokeWidth={5}
            />
            {Array.from({ length: 8 }, (_, i) => (
              <CellValues
                key={i}
                cx={X0 + i * CW + CW / 2}
                cy={TOP_MID}
                values={[{ text: "0" }]}
              />
            ))}
            <text
              x={W / 2}
              y={252}
              textAnchor="middle"
              dominantBaseline="central"
              style={NOTE}
            >
              red から 16 個ぶん
            </text>
          </g>
          <g style={fade(at("far", 5))}>
            <path d={LINK} />
            <text x={X0} y={FAR_NAME_Y} dominantBaseline="central" style={NOTE}>
              さらに先
            </text>
            {Array.from({ length: 8 }, (_, i) => (
              <rect
                key={i}
                className="stroke-ng"
                strokeDasharray="8 6"
                x={X0 + i * CW}
                y={FAR_Y}
                width={CW}
                height={CH}
                rx={8}
              />
            ))}
          </g>
          <g style={fade(at("stamp", 7))}>
            <circle
              className="fill-primary"
              stroke="none"
              cx={MARK_X}
              cy={FAR_MID}
              r={11}
            />
            <Label x={MARK_X} y={FAR_Y + CH + 20} text="印" />
          </g>
        </Figure>
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("run", 6), at("runOut", 9))}
      >
        <CodeBlock block="crash-run" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("callout", 9), at("calloutOut", 10))}
      >
        <div className="callout warn">
          異常終了したときは、
          <br />
          それより前の書き込みも疑います。
        </div>
      </Place>
      <Place x={72} y={468} width={1063} style={reveal(at("submit", 10))}>
        <CodeBlock block="crash-submit" />
      </Place>
    </Stage>
  );
}
