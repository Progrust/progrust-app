// シーン overflow（バッファオーバーフロー）の見た目の部品。
//
// 左にコード staff（x 72・y 149・幅 540）、右に図（x 644・y 149・幅 491・高さ 200）。下段（x 72・y 500・幅 1063）は、
// staff-run-short、staff-run-long、staff-submit、callout のどれか 1 つ。
//
// 状態:
//   1: H1「staff の人だけを、本部に通す」＋ コード（o1 の「これは」）
//   2: 5 行目の "guest" にマーカー。図（role は guest、name は \0 が 8 つ）（o2 の「5 行目」）
//   3: name に hana が入り、下段に staff-run-short（o2 の「hana」）
//   4: 7 行目の %s にマーカー（"guest" のマーカーは消す）（o3 の「%s」）
//   5: H2「長い名前で、本部に入れてしまった」に替える。下段を staff-run-long に替える。図はまだ変えない
//      （o4 の「本部に入れます」）
//   6: 図の name が a〜h に変わる（o6 の「name」）
//   7: role が staff に変わり、赤い枠。8 行目の "staff" にマーカー（o6 の「role」）
//   8: 下段を staff-submit に替える（o7 の「下のように」）
//   9: 下段を callout ①（ng）に替える（o9 の「あふれて」）
//   10: H3「入力する人が、中の値を選べてしまう」に替える。下段は callout ① のまま（o10 の「入力する人」）
//   11: callout ②（warn）に替える（o10 の「入力を工夫」）
//   12: callout ③（warn）に替える（o12 の「いまも」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コード・図・出力・callout は現れる。下段の差し替えと見出しは入れ替える。マーカーは描く。
//   箱の値の入れ替わりは、その場で前の値が消えてから、次の値が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { CellValues, Figure, Outline, Row } from "../components/Boxes";
import {
  bodyCamera,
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

export const states = 12;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "mGuest", line: 5, text: '"guest"', from: 2, to: 3 },
  { key: "mScan", line: 7, text: "%s", from: 4 },
  { key: "mStaff", line: 8, text: '"staff"', from: 7 },
];

// 図の位置。上の段が name の 8 つの箱、下の段が role の 8 つの箱。
const W = 491;
const H = 200;
const CW = 54;
const CH = 54;
const X0 = 30;
const RIGHT = X0 + CW * 8;
const NAME_Y = 14;
const TOP_Y = 28;
const TOP_MID = TOP_Y + CH / 2;
const TURN_Y = 102;
const ROLE_NAME_Y = 121;
const ROLE_Y = 136;
const ROLE_MID = ROLE_Y + CH / 2;

// 上の段の右端から、下の段の左端への細い矢印（メモリの上で続いていることを示す）。
const LINK = [
  `M ${RIGHT} ${TOP_MID}`,
  `H ${RIGHT + 6}`,
  `Q ${RIGHT + 20} ${TOP_MID} ${RIGHT + 20} ${TOP_MID + 14}`,
  `V ${TURN_Y - 14}`,
  `Q ${RIGHT + 20} ${TURN_Y} ${RIGHT + 6} ${TURN_Y}`,
  `H 22`,
  `Q 8 ${TURN_Y} 8 ${TURN_Y + 14}`,
  `V ${ROLE_MID - 14}`,
  `Q 8 ${ROLE_MID} 22 ${ROLE_MID}`,
  `H ${X0 - 2}`,
].join(" ");

const NUL = "\\0";
const HANA = ["h", "a", "n", "a"] as const;
const LONG = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const GUEST = ["g", "u", "e", "s", "t", NUL, NUL, NUL] as const;
const STAFF = ["s", "t", "a", "f", "f", NUL, NUL, NUL] as const;

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・diagram・zeroOut（name の先頭 4 つの \0 が消える）・
// hana0〜hana3（hana が現れる）・shortOut（name の値が消える）・long0〜long7・roleOut（guest が消える）・
// role0〜role7（staff が現れる）・frame（赤い枠）・short・shortRunOut・longRun・longRunOut・submit・submitOut・
// ng・ngOut・warn1・warn1Out・warn2、headIn1〜3・headOut2〜3。
export default function OverflowView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const zeroOut = at("zeroOut", 3);
  const shortOut = at("shortOut", 6);
  const roleOut = at("roleOut", 7);
  return (
    <Stage>
      <Headings
        texts={[
          "staff の人だけを、本部に通す",
          "長い名前で、本部に入れてしまった",
          "入力する人が、中の値を選べてしまう",
        ]}
        from={[1, 5, 10]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={540} style={reveal(at("code", 1))}>
        <CodeBlock block="staff" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={644} y={149} width={W} style={reveal(at("diagram", 2))}>
        <Figure
          width={W}
          height={H}
          label={
            state >= 7
              ? "name の 8 つの箱が abcdefgh で埋まり、続きの staff が、隣の role の箱に入って、guest が staff に変わった"
              : state >= 6
                ? "name の 8 つの箱が abcdefgh で埋まり、すぐ後ろに role の 8 つの箱が続く"
                : state >= 3
                  ? "name の 8 つの箱に hana が入り、すぐ後ろに guest の入った role の 8 つの箱が続く"
                  : "空の name の 8 つの箱のすぐ後ろに、guest の入った role の 8 つの箱が続く"
          }
        >
          <text
            className="code"
            x={X0}
            y={NAME_Y}
            dominantBaseline="central"
          >
            name
          </text>
          <text
            className="code"
            x={X0}
            y={ROLE_NAME_Y}
            dominantBaseline="central"
          >
            role
          </text>
          <Row x={X0} y={TOP_Y} w={CW} h={CH} count={8} />
          <Row x={X0} y={ROLE_Y} w={CW} h={CH} count={8} />
          <path d={LINK} />
          <path
            d={`M ${X0 - 10} ${ROLE_MID - 7} L ${X0 - 2} ${ROLE_MID} L ${X0 - 10} ${ROLE_MID + 7}`}
          />
          {LONG.map((long, i) => (
            <CellValues
              key={i}
              cx={X0 + i * CW + CW / 2}
              cy={TOP_MID}
              values={[
                {
                  text: NUL,
                  t: i < HANA.length ? 1 - zeroOut : 1 - shortOut,
                },
                ...(i < HANA.length
                  ? [
                      {
                        text: HANA[i],
                        t: at(`hana${i}`, 3) * (1 - shortOut),
                      },
                    ]
                  : []),
                { text: long, t: at(`long${i}`, 6) },
              ]}
            />
          ))}
          {GUEST.map((guest, i) => (
            <CellValues
              key={i}
              cx={X0 + i * CW + CW / 2}
              cy={ROLE_MID}
              values={[
                { text: guest, t: 1 - roleOut },
                { text: STAFF[i], t: at(`role${i}`, 7) },
              ]}
            />
          ))}
          {STAFF.slice(0, 6).map((_, i) => (
            <Outline
              key={i}
              x={X0 + i * CW}
              y={ROLE_Y}
              width={CW}
              height={CH}
              kind="ng"
              t={at("frame", 7)}
            />
          ))}
        </Figure>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("short", 3), at("shortRunOut", 5))}
      >
        <CodeBlock block="staff-run-short" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("longRun", 5), at("longRunOut", 8))}
      >
        <CodeBlock block="staff-run-long" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 8), at("submitOut", 9))}
      >
        <CodeBlock block="staff-submit" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("ng", 9), at("ngOut", 11))}
      >
        <div className="callout ng">
          入りきらないデータが、隣の値を書き換えます。
        </div>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("warn1", 11), at("warn1Out", 12))}
      >
        <div className="callout warn">
          入力を工夫するだけで、中の値を選んで変えられます。
        </div>
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("warn2", 12))}>
        <div className="callout warn">
          古くから攻撃に使われ、いまも続く問題です。
        </div>
      </Place>
    </Stage>
  );
}
