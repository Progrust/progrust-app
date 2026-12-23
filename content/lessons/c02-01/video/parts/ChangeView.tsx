// シーン change（指す先を変える）の見た目の部品。
//
// 見出しの下、左にコード（change。幅 580）、右の列（x 684・幅 451）に、上に図（高さ 270）、下（y 443）に
// change-output と callout を同じ位置で置く。図は、右に上から living の箱（26・0x1004）と bedroom の箱
// （24・0x1000）、左の縦の中央に room の箱を置き、room から指す先へ矢印を引く。
//
// 状態:
//   1: 見出し「ポインタの指す先は、後から変えられる」だけ（シーンの先頭）
//   2: ＋ コード（c1 の「これは」）
//   3: 7 行目を残して淡くし、*room にマーカー。3 つの箱と、room（中は 0x1004）から living への矢印を出す。続けて
//      living を 26 から 28 に入れ替え、その箱を主役にする（c2 の「7 行目」。値は「28 に」）
//   4: 主役を消す。8 行目を残し、行の頭の room にマーカー。room の中を 0x1000 に入れ替え、矢印の先を bedroom へ
//      移す（c3 の「8 行目」。箱の中と矢印は「bedroom のアドレス」）
//   5: living の 28 と bedroom の 24 は変えない。room の箱を主役にする（c4 の「room の指す先」）
//   6: 主役を消す。9 行目を残し、*room にマーカー。bedroom を 24 から 20 に入れ替え、その箱を主役にする
//      （c5 の「9 行目」。値は「20 に」）
//   7: マーカーと主役を消し、10 行目を残す。change-output を出す（c6 の「実行すると」）
//   8: 見出し 2「* の有無で、変わるものが違う」に替える。7・8・9 行目を残し、8 行目の room と、7・9 行目の *room に
//      マーカー。出力を callout に入れ替える（見出しは c7 の文頭。callout は「指す先を変え」）
//   9: 画面は変えない（c8。言葉だけで伝える）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くするのは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の箱は不透明度だけで現れる
//   （12 フレーム）。主役は 12 フレームで現れ、8 フレームで消える。値は、古い値が消えてから新しい値が現れる。
//   矢印の向きが変わるときは、先を 30 フレームで移す。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  PointerArrow,
  PointerFigure,
  ROOM_X,
  TARGET_X,
  VarBox,
} from "../components/PointerDiagram";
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

export const states = 9;

export const camera: CameraView = bodyCamera(0);

export const CODE_LINES = lineRange(3, 12);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [7];
  if (state === 4 || state === 5) return [8];
  if (state === 6) return [9];
  if (state === 7) return [10];
  if (state >= 8) return [7, 8, 9];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mFirst", line: 7, text: "*room", from: 3, to: 3 },
  { key: "mAssign", line: 8, text: "room", from: 4, to: 5 },
  { key: "mSecond", line: 9, text: "*room", from: 6, to: 6 },
  { key: "mSum7", line: 7, text: "*room", from: 8 },
  { key: "mSum8", line: 8, text: "room", from: 8 },
  { key: "mSum9", line: 9, text: "*room", from: 8 },
];

// 図の寸法。
const H = 270;
const LIVING_Y = 30;
const BEDROOM_Y = 174;
const ROOM_Y = 102;
const BOX_MID = 30;

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key
// （マーカー）、boxes（3 つの箱）・line・head（矢印）、livingOld・livingNew（26 → 28）、roomOld・roomNew
// （0x1004 → 0x1000）、move（矢印の先が bedroom へ移る）、bedOld・bedNew（24 → 20）、livingPrimary・roomPrimary・
// bedPrimary（主役）、headOut・headIn（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function ChangeView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const move = at("move", 4);
  const livingMid = LIVING_Y + BOX_MID;
  const bedroomMid = BEDROOM_Y + BOX_MID;
  return (
    <Stage>
      <SwapHeading
        first="ポインタの指す先は、後から変えられる"
        second="* の有無で、変わるものが違う"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="change"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="room の指す先が living から bedroom に変わり、*room への代入で変わる変数も変わる"
        >
          <VarBox
            x={TARGET_X}
            y={LIVING_Y}
            name="living"
            values={[
              { text: "26", t: 1 - at("livingOld", 3) },
              { text: "28", t: at("livingNew", 3) },
            ]}
            address="0x1004"
            t={at("boxes", 3)}
            primary={pv(p, "livingPrimary", state === 3 ? 1 : 0)}
          />
          <VarBox
            x={TARGET_X}
            y={BEDROOM_Y}
            name="bedroom"
            values={[
              { text: "24", t: 1 - at("bedOld", 6) },
              { text: "20", t: at("bedNew", 6) },
            ]}
            address="0x1000"
            t={at("boxes", 3)}
            primary={pv(p, "bedPrimary", state === 6 ? 1 : 0)}
          />
          <VarBox
            x={ROOM_X}
            y={ROOM_Y}
            name="room"
            values={[
              { text: "0x1004", t: 1 - at("roomOld", 4) },
              { text: "0x1000", t: at("roomNew", 4) },
            ]}
            t={at("boxes", 3)}
            primary={pv(p, "roomPrimary", state === 5 ? 1 : 0)}
          />
          <PointerArrow
            fromY={ROOM_Y + BOX_MID}
            toY={livingMid + (bedroomMid - livingMid) * move}
            line={at("line", 3)}
            head={at("head", 3)}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-443">
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 8))}>
            <CodeBlock block="change-output" />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("callout", 8))}>
              <code>room = …</code> は指す先を、
              <br />
              <code>*room = …</code> は指す先の
              <br />
              値を変えます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
