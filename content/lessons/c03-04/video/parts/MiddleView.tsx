// シーン middle（領域の途中を解放する）の見た目の部品。
//
// 左にコード middle（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 436・幅 1063）は、
// callout、middle-run、middle-submit のどれか 1 つ。
// mio の矢印は、箱の列の上の辺を上から指す（先を横に移せるように）。
//
// 状態:
//   1: 見出し「領域の途中は、free に渡せない」だけ（シーンの先頭）
//   2: 下段に callout（info）（m1 の「渡してよい」）
//   3: ＋ コード ＋ 図（3 つの値、1 つ目を指す mio の矢印、「先頭」）。callout は残す（m2 の「これは」）
//   4: 12 行目の mio++ にマーカー。矢印の先が 2 つ目の箱へ移る（m3 の「進みます」。マーカーは「12 行目」）
//   5: 14 行目の free(mio) にマーカー。矢印が赤くなり、「× 途中」（m3 の「14 行目」）
//   6: 下段を middle-run に替える（m4 の「SIGABRT」）
//   7: 下段を middle-submit に替える（m6 の「下のように」）
//   8: 見出し「先頭を指すポインタを、残しておく」。下段を callout（tip）に替える。14 行目のマーカーを消す。
//      「先頭」を fill-primary にする（m8 の「先頭を指す」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: twice と同じ。矢印の先は「移る」30 フレーム。
import { CodeBlock, lerp, type CameraView } from "../../../../../src/video";
import {
  Cells,
  CrossNote,
  Figure,
  Note,
  Pointer,
  Region,
  type ArrowPath,
} from "../components/Diagram";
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

export const states = 8;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m12", line: 12, text: "mio++", from: 4, to: 4 },
  { key: "m14", line: 14, text: "free(mio)", from: 5, to: 7 },
];

const CELL_X = 170;
const CELL_Y = 112;
const CELL_W = 80;

// 矢印の先の x。moved は 1 つ目の箱（0）から 2 つ目の箱（1）へ移った割合。
function arrowTo(moved: number): ArrowPath {
  const x = lerp(CELL_X + CELL_W / 2, CELL_X + CELL_W * 1.5, moved);
  const control = lerp(170, 220, moved);
  return {
    from: [84, 80],
    line: `M 84 80 C ${control} 80 ${x} 80 ${x} 108`,
    head: `M ${x - 8} 99 L ${x} 108 L ${x + 8} 99`,
  };
}

// p（省ける）: 動きの進み具合。キーは info・infoOut・code（コードと図が現れる）・MARKS の key・move（矢印が
// 移る）・ng・middle（「× 途中」）・run・runOut・submit・submitOut・tip・keep（「先頭」が主役の色になる）、
// headIn1〜2・headOut2。
export default function MiddleView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const keep = at("keep", 8);
  return (
    <Stage>
      <Headings
        texts={[
          "領域の途中は、free に渡せない",
          "先頭を指すポインタを、残しておく",
        ]}
        from={[1, 8]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 3))}>
        <CodeBlock block="middle" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 3))}>
        <Figure
          height={256}
          label="mio は 2 ゲーム目の箱へ進んでいて、領域の先頭を指すポインタが無い"
        >
          <Region x={150} y={0} width={281} height={210} />
          <Note
            x={415}
            y={20}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          <Note
            x={CELL_X + (CELL_W * 3) / 2}
            y={48}
            text="1〜3 ゲーム目の得点"
            anchor="middle"
          />
          <Cells
            x={CELL_X}
            y={CELL_Y}
            width={CELL_W}
            values={[
              [{ id: "90", text: "90", t: 1 }],
              [{ id: "128", text: "128", t: 1 }],
              [{ id: "140", text: "140", t: 1 }],
            ]}
          />
          <Note
            x={CELL_X + CELL_W / 2}
            y={180}
            text="先頭"
            anchor="middle"
            t={1 - keep}
          />
          <Note
            x={CELL_X + CELL_W / 2}
            y={180}
            text="先頭"
            anchor="middle"
            className="fill-primary"
            t={keep}
          />
          <CrossNote
            x={CELL_X + CELL_W * 1.5 - 29}
            y={180}
            text="途中"
            t={at("middle", 5)}
          />
          <Pointer
            name="mio"
            x={52}
            y={60}
            arrow={arrowTo(at("move", 4))}
            ng={at("ng", 5)}
          />
        </Figure>
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("info", 2), at("infoOut", 6))}
      >
        <div className="callout info">
          渡してよいのは、<code>malloc</code>{" "}
          などが返したアドレスと、NULL だけです。
        </div>
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("run", 6), at("runOut", 7))}
      >
        <CodeBlock block="middle-run" />
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("submit", 7), at("submitOut", 8))}
      >
        <CodeBlock block="middle-submit" />
      </Place>
      <Place x={72} y={436} width={1063} style={reveal(at("tip", 8))}>
        <div className="callout tip">
          進めるポインタを別にして、mio は動かさないようにします。
        </div>
      </Place>
    </Stage>
  );
}
