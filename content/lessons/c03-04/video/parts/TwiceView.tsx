// シーン twice（同じ領域を 2 回解放する）の見た目の部品。
//
// 左にコード twice（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 500・幅 1063）は、
// twice-run、twice-submit、twice-freed のどれか 1 つ。
//
// 状態:
//   1: 見出し「同じ領域を、2 回解放している」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（実線の 3 つの箱、1 つ目に 128）（a1 の「これは」）
//   3: 図に mio の名前・箱・矢印（a2 の「mio」）
//   4: 11 行目の free(mio) にマーカー。箱が破線になり、128 が消え、「解放した」（a2 の「11 行目」）
//   5: 12 行目の free(mio) にもマーカー（a2 の「12 行目」）
//   6: mio の矢印が赤くなる（a3 の「アドレスが残ります」）
//   7: 見出し「二重解放は、未定義動作」。「× 2 回目の解放」（a4 の「二重解放と呼びます」）
//   8: 下段に twice-run（a5 の「SIGABRT」）
//   9: 下段を twice-submit に替える（a8 の「下のように」）
//   10: マーカーを 12 行目だけにする（a9 の「12 行目」）
//   11: 下段を twice-freed に替える。11 行目と 12 行目にマーカー（a10 の「1 回目に」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コードと図は現れる。マーカーは描く。箱の実線が破線になるのは不透明度の重ね合わせ 16 フレーム。
// mio の矢印は、線を描いてから矢じりを出す。見出しと下段は入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { CrossNote, Note } from "../components/Diagram";
import { CELL_X, OneRegion, UNDER_Y } from "../components/OneRegion";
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
  { key: "m11", line: 11, text: "free(mio)", from: 4, to: 9 },
  { key: "m12", line: 12, text: "free(mio)", from: 5 },
  { key: "m11again", line: 11, text: "free(mio)", from: 11 },
];

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・mio・mioLine・mioHead・
// v128Out・freed・freedLabel・ng・twiceNote・run・runOut・submit・submitOut・freedAt、headIn1〜2・headOut2。
export default function TwiceView({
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
        texts={["同じ領域を、2 回解放している", "二重解放は、未定義動作"]}
        from={[1, 7]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock block="twice" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <OneRegion
          label="mio が指す領域は、もう解放したのに、2 回目の free に渡されている"
          values={[{ id: "128", text: "128", t: 1 - at("v128Out", 4) }]}
          freed={at("freed", 4)}
          mio={{
            t: at("mio", 3),
            line: at("mioLine", 3),
            head: at("mioHead", 3),
            ng: at("ng", 6),
          }}
        >
          <Note
            x={CELL_X}
            y={UNDER_Y}
            text="解放した"
            t={at("freedLabel", 4)}
          />
          <CrossNote
            x={CELL_X + 96}
            y={UNDER_Y}
            text="2 回目の解放"
            t={at("twiceNote", 7)}
          />
        </OneRegion>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 8), at("runOut", 9))}
      >
        <CodeBlock block="twice-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 9), at("submitOut", 11))}
      >
        <CodeBlock block="twice-submit" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("freedAt", 11))}>
        <CodeBlock block="twice-freed" />
      </Place>
    </Stage>
  );
}
