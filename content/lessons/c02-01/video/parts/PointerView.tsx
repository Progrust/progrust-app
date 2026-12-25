// シーン pointer（ポインタ型の変数）の見た目の部品。
//
// 見出しの下、左にコード（pointer。幅 580）、右の列（x 684・幅 451）に、上に図（高さ 140）、下（y 313）に callout。
// 図は、左に room の箱、右に living の箱（同じ高さ）で、room から living へ矢印を引く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「ポインタは、アドレスを入れる変数」だけ（シーンの先頭）
//   2: ＋ コード（p1 の「これは」）
//   3: 4・5 行目を残して淡くし、5 行目の &living にマーカー（p2 の「5 行目」）
//   4: マーカーを 5 行目の int * に変え、callout を出す（p3 の「int *」。callout は「int の変数」）
//   5: マーカーを消し、living の箱（26・0x1004）と room の箱（中に 0x1004）を出す（p4 の「右の図」。
//      room の箱の中は「0x1004」）
//   6: 矢印を引く（p5 の「指す」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −51）。
//
// 動きの指示:
//   コード・callout は現れる（16 フレーム、下から 16px）。淡くするのは 8 フレーム。マーカーは 12 フレームで描き、
//   次のマーカーを引くときに 8 フレームで消す。図の箱は不透明度だけで現れる（12 フレーム）。矢印は 18 フレームで
//   描き、矢じりは 14 フレーム後から 6 フレーム。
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
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 6;

export const camera: CameraView = bodyCamera(-51);

export const CODE_LINES = lineRange(3, 10);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3) return [4, 5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mAmp", line: 5, text: "&living", from: 3, to: 3 },
  { key: "mType", line: 5, text: "int *", from: 4, to: 4 },
];

// 図の寸法。
const H = 140;
const Y = 30;
const MID_Y = Y + 30;

// p（省ける）: 動きの進み具合。キーは code・callout（現れる）、MARKS の key（マーカー）、living・address（箱と、
// room の箱の中のアドレス）・room・line・head（矢印）。codeDim（省ける）: コードの行を淡くする度合い。
export default function PointerView({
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
      <h1>ポインタは、アドレスを入れる変数</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="pointer"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="ポインタ room に living のアドレス 0x1004 が入っていて、room は living を指す"
        >
          <VarBox
            x={TARGET_X}
            y={Y}
            name="living"
            values={[{ text: "26" }]}
            address="0x1004"
            t={at("living", 5)}
          />
          <VarBox
            x={ROOM_X}
            y={Y}
            name="room"
            values={[{ text: "0x1004", t: at("address", 5) }]}
            t={at("room", 5)}
          />
          <PointerArrow
            fromY={MID_Y}
            toY={MID_Y}
            line={at("line", 6)}
            head={at("head", 6)}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-313" style={reveal(at("callout", 4))}>
        <div className="callout info">
          <code>int *</code> は、int の変数の
          <br />
          アドレスを入れる型です。
        </div>
      </div>
    </Stage>
  );
}
