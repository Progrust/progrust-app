// シーン silent（警告が出ない初期化忘れ）の見た目の部品。
//
// 左上にコード fare-func（x 72・y 149・幅 520）。右の列（x 624・幅 511）に、fare-main（y 149）、または fare-run
// （y 149）と fare-submit（y 273）。下段（x 72・y 468・幅 1063）に callout A・B。
//
// 状態:
//   1: H1「関数に分けると、警告が消える」とコード fare-func（f1 の「今度は」）
//   2: 4 行目の age >= 12 と 6 行目の age >= 6 にマーカー（f1 の「6 歳未満」）
//   3: ＋ fare-main（f2 の「呼び出し元」）と 15 行目の &fare にマーカー（f2 の「アドレス」）。fare-func のマーカーは消す
//   4: ＋ callout A（f3 の「警告は」）
//   5: fare-main と callout A を消し、＋ fare-run（f4 の「1」）
//   6: ＋ fare-submit（f4 の「0 が出力」）
//   7: H2「正しい値が出ても、誤りは残っている」に替える（f6 の「たまたま」）
//   8: fare-run を消し、＋ callout B（fare-submit は残す）（f7 の「報告しない」）
//   9: H3「宣言と同時に、初期化しておく」に替え、fare-submit・callout B を消して fare-main を戻す。14 行目を残して
//      淡くし、int fare; にマーカー（f8 の「14 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム）。消えるときは 8 フレーム。淡くするは 8 フレーム、マーカーは
//   12 フレーム。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  dimLines,
  fade,
  Headings,
  inOut,
  lineRange,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = bodyCamera;

export const MAIN_LINES = lineRange(14, 16);

export function mainKeep(state: number): number[] | undefined {
  return state >= 9 ? [14] : undefined;
}

const FUNC_MARKS: readonly StateMark[] = [
  { key: "mAge12", line: 4, text: "age >= 12", from: 2, to: 2 },
  { key: "mAge6", line: 6, text: "age >= 6", from: 2, to: 2 },
];

const MAIN_MARKS: readonly StateMark[] = [
  { key: "mAddress", line: 15, text: "&fare", from: 3, to: 8 },
  { key: "mDecl", line: 14, text: "int fare;", from: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・main・mainOut・back（fare-main が戻る）・a・aOut（callout A）・run・
// runOut・submit・submitOut・b・bOut（callout B）、FUNC_MARKS・MAIN_MARKS の key、headOut2・headIn2・headOut3・
// headIn3（見出し）。mainDim（省ける）: fare-main の行を淡くする度合い。
export default function SilentView({
  state,
  p,
  mainDim,
}: {
  state: number;
  p?: Prog;
  mainDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  // fare-main は、状態 3〜4 と状態 9 で映す。
  const first = pv(p, "main", state >= 3 ? 1 : 0);
  const firstOut = at("mainOut", 5);
  const back = at("back", 9);
  const mainStyle =
    back > 0
      ? reveal(back)
      : firstOut > 0
        ? fade(1 - firstOut)
        : reveal(first);
  // 戻るまでは、消える前の状態のマーカーを残す。
  const mainState = back > 0 ? 9 : Math.min(state, 4);
  return (
    <Stage>
      <Headings
        texts={[
          "関数に分けると、警告が消える",
          "正しい値が出ても、誤りは残っている",
          "宣言と同時に、初期化しておく",
        ]}
        from={[7, 9]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={520} style={reveal(at("code", 1))}>
        <CodeBlock block="fare-func" marks={stateMarks(FUNC_MARKS, state, p)} />
      </Place>
      <Place x={624} y={149} width={511} style={mainStyle}>
        <CodeBlock
          block="fare-main"
          marks={stateMarks(MAIN_MARKS, mainState, p)}
          lines={dimLines(MAIN_LINES, mainKeep(mainState), mainDim)}
        />
      </Place>
      <Place
        x={624}
        y={149}
        width={511}
        style={inOut(at("run", 5), at("runOut", 8))}
      >
        <CodeBlock block="fare-run" />
      </Place>
      <Place
        x={624}
        y={273}
        width={511}
        style={inOut(at("submit", 6), at("submitOut", 9))}
      >
        <CodeBlock block="fare-submit" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("a", 4), at("aOut", 5))}
      >
        <div className="callout warn">clang の警告は、出ません。</div>
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("b", 8), at("bOut", 9))}
      >
        <div className="callout ng">
          決まっていない値を使っても、
          <br />
          メモリの検査は報告しません。
        </div>
      </Place>
    </Stage>
  );
}
