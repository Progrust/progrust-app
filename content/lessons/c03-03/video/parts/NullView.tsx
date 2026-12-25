// シーン null（NULL を入れる習慣）の見た目の部品。
//
// 左にコード null → null-check（同じ位置。x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。
// 下段（x 72・y 468・幅 1063）は、null-run、null-submit、null-check-run のどれか 1 つ。
//
// 状態:
//   1: H1「解放したら、NULL を入れる」＋ 図（破線の 3 つの空の箱、「解放した」、spring と赤い矢印）（シーンの先頭）
//   2: ＋ コード null（n2 の「これは」）
//   3: 11 行目の spring = NULL にマーカー。矢印が消え、箱に NULL（n2 の「NULL を入れる」）
//   4: 12 行目の spring[0] にマーカー（n3 の「12 行目」）
//   5: 下段に null-run（n3 の「シグナル」）
//   6: H2「止まるので、誤りに早く気づける」に替える（n5 の「止まるほうが」）
//   7: null-run を null-submit に替える（n6 の「下のように」）
//   8: H3「使う前に、NULL かどうかを確かめる」に替え、null を null-check に替える。null-submit と
//      マーカーを消す（n8 の「次は」）
//   9: 12 行目の spring != NULL にマーカー（n8 の「12 行目」）
//   10: 15 行目の printf の呼び出しにマーカー（n9 の「15 行目」）
//   11: 下段に null-check-run（n9 の「春の記録」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: stale と同じ。コードの差し替えは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { PointerDiagram } from "../components/PointerDiagram";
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

export const states = 11;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "mNull", line: 11, text: "spring = NULL", from: 3, to: 3 },
  { key: "mRead", line: 12, text: "spring[0]", from: 4, to: 7 },
];

const CHECK_MARKS: readonly StateMark[] = [
  { key: "mIf", line: 12, text: "spring != NULL", from: 9, to: 9 },
  {
    key: "mElse",
    line: 15,
    text: 'printf("春の記録はありません\\n")',
    from: 10,
  },
];

// p（省ける）: 動きの進み具合。キーは code・codeOut（null が現れて消える）・check（null-check）・MARKS と
// CHECK_MARKS の key・gone（矢印が消える）・nul（NULL が現れる）・run・runOut・submit・submitOut・checkRun、
// headIn1〜3・headOut2〜3。
export default function NullView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "解放したら、NULL を入れる",
          "止まるので、誤りに早く気づける",
          "使う前に、NULL かどうかを確かめる",
        ]}
        from={[1, 6, 8]}
        state={state}
        p={p}
      />
      <Place
        x={72}
        y={149}
        width={600}
        style={inOut(at("code", 2), at("codeOut", 8))}
      >
        <CodeBlock block="null" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={72} y={149} width={600} style={reveal(at("check", 8))}>
        <CodeBlock
          block="null-check"
          marks={stateMarks(CHECK_MARKS, state, p)}
        />
      </Place>
      <Place x={704} y={149} width={431}>
        <PointerDiagram
          label="spring に NULL が入り、解放した領域を指さなくなる"
          freed={1}
          freedLabel={1}
          spring={{
            name: "spring",
            ng: 1,
            gone: at("gone", 3),
            nul: at("nul", 3),
          }}
        />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("run", 5), at("runOut", 7))}
      >
        <CodeBlock block="null-run" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("submit", 7), at("submitOut", 8))}
      >
        <CodeBlock block="null-submit" />
      </Place>
      <Place x={72} y={468} width={1063} style={reveal(at("checkRun", 11))}>
        <CodeBlock block="null-check-run" />
      </Place>
    </Stage>
  );
}
