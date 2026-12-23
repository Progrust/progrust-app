// シーン typedef の見た目の部品。
//
// 見出しの下、左にコード before（x 72・幅 540）、右にコード after（x 644・幅 491）を並べ、下（y 468・幅 1063）に
// callout を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「typedef で、型に別の名前を付ける」だけ（シーンの先頭）
//   2: ＋ 左のコード（y1 の「左は」）
//   3: 左の 9 行目を残して淡くし、struct Plant にマーカー（y1 の「9 行目」。y2 では変えない）
//   4: 左のマーカーを消し、淡くしたのを戻す。＋ 右のコード。右の 3 行目の typedef にマーカー（y3 の「右は」、
//      「typedef」）
//   5: ＋ callout（y4 の「後ろに」）
//   6: 右の 3〜6 行目を残し、typedef のマーカーを消して、3 行目の struct { と 6 行目の } にマーカー。続けて、それを
//      消して 6 行目の Plant にマーカー（y5 の「3 行目」、「その後ろの Plant」）
//   7: 右の 9 行目を残し、Plant にマーカー（y6 の「9 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -20）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コードと callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで描き、
//   消すときは 8 フレーム。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BODY_CAMERA,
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

export const states = 7;

export const camera: CameraView = { ...BODY_CAMERA, y: -20 };

export const CODE_LINES = lineRange(3, 9);

export function beforeKeep(state: number): number[] | undefined {
  return state === 3 ? [9] : undefined;
}

export function afterKeep(state: number): number[] | undefined {
  if (state === 6) return [3, 4, 5, 6];
  if (state === 7) return [9];
  return undefined;
}

export const BEFORE_MARKS: readonly StateMark[] = [
  { key: "mOld", line: 9, text: "struct Plant", from: 3, to: 3 },
];

// 状態 6 の動き終わりは、後から引く Plant のマーカー（struct { と } は、その前に消える）。
export const AFTER_MARKS: readonly StateMark[] = [
  { key: "mTypedef", line: 3, text: "typedef", from: 4, to: 5 },
  { key: "mOpen", line: 3, text: "struct {", from: 0, to: -1 },
  { key: "mClose", line: 6, text: "}", from: 0, to: -1 },
  { key: "mAlias", line: 6, text: "Plant", from: 6, to: 6 },
  { key: "mUse", line: 9, text: "Plant", from: 7, to: 7 },
];

// p（省ける）: 動きの進み具合。キーは before・after・callout（現れる）と、BEFORE_MARKS・AFTER_MARKS の key。
// beforeDim・afterDim（省ける）: コードの行を淡くする度合い。
export default function TypedefView({
  state,
  p,
  beforeDim,
  afterDim,
}: {
  state: number;
  p?: Prog;
  beforeDim?: Dim;
  afterDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>typedef で、型に別の名前を付ける</h1>
      <div className="pos-code code-before" style={reveal(at("before", 2))}>
        <CodeBlock
          block="before"
          marks={stateMarks(BEFORE_MARKS, state, p)}
          lines={dimLines(CODE_LINES, beforeKeep(state), beforeDim)}
        />
      </div>
      <div className="pos-code code-after" style={reveal(at("after", 4))}>
        <CodeBlock
          block="after"
          marks={stateMarks(AFTER_MARKS, state, p)}
          lines={dimLines(CODE_LINES, afterKeep(state), afterDim)}
        />
      </div>
      <div className="pos-foot foot-typedef">
        <div className="callout info" style={reveal(at("callout", 5))}>
          <code>typedef</code> の後ろに、元の型、付ける名前の順に書きます。
        </div>
      </div>
    </Stage>
  );
}
