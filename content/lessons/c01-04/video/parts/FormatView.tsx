// シーン format（printf の書式）の見た目の部品。
//
// 見出しの下、左にコード（format）、右の列に、上から表（書式・出力する値・出力の例）と callout を置く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「書式は、出力する値の型に合わせる」（シーンの先頭）
//   2: ＋ 表の見出しの行と %d・%f の行（f1）
//   3: ＋ コード（f2）
//   4: 6 行目の %ld にマーカー。表の %ld の行（f3）
//   5: マーカーを 7 行目の %zu に移す。表の %zu の行（f3）
//   6: マーカーを 5 行目の 'A' に移す（f4）
//   7: マーカーを 8 行目の %c に移す。表の %c の行（f5）
//   8: マーカーを 9 行目の %d に移す。callout を出す（f6）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・4・5・7: 表の行は、読み上げの言葉で 16 フレームで現れる。
//   状態 3: コードが現れる（16 フレーム、下から 16px）。状態 4〜8: マーカーを 12 フレームで描く。
//   状態 8: callout は、f6 の「六十五」で現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  CAMERA,
  pv,
  reveal,
  rowRule,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = CAMERA;

const MARKS: Record<number, MarkSpec> = {
  4: { line: 6, text: "%ld" },
  5: { line: 7, text: "%zu" },
  6: { line: 5, text: "'A'" },
  7: { line: 8, text: "%c" },
  8: { line: 9, text: "%d" },
};

// from: 行を出す状態。
const ROWS = [
  { key: "rd", from: 2, spec: "%d", value: <>int の値</>, example: "135" },
  { key: "rf", from: 2, spec: "%f", value: <>double の値</>, example: "3.500000" },
  { key: "rld", from: 4, spec: "%ld", value: <>long の値</>, example: "3000000000" },
  {
    key: "rzu",
    from: 5,
    spec: "%zu",
    value: (
      <>
        <code>sizeof</code> の結果
      </>
    ),
    example: "8",
  },
  { key: "rc", from: 7, spec: "%c", value: <>文字</>, example: "A" },
];

// p（省ける）: 動きの進み具合。キーは code・table・callout（現れる）、mark（マーカー）、rd・rf・rld・rzu・rc（行）。
export default function FormatView({ state, p }: { state: number; p?: Prog }) {
  const mark = MARKS[state];
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>書式は、出力する値の型に合わせる</h1>
      <div className="pos-code format-code" style={reveal(at("code", 3))}>
        <CodeBlock
          block="format"
          marks={mark ? [{ ...mark, progress: pv(p, "mark", 1) }] : []}
        />
      </div>
      <div className="pos-right format-right stack">
        <table className="format-table" style={reveal(at("table", 2))}>
          <thead>
            <tr>
              <th className="col-spec">書式</th>
              <th className="col-value">出力する値</th>
              <th className="col-example">出力の例</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const t = at(r.key, r.from);
              const rule = rowRule(t);
              return (
                <tr key={r.key} style={reveal(t)}>
                  <td style={rule}>
                    <code>{r.spec}</code>
                  </td>
                  <td style={rule}>{r.value}</td>
                  <td style={rule}>{r.example}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="callout info" style={reveal(at("callout", 8))}>
          char の <code>&#39;A&#39;</code> を <code>%d</code> で出すと、
          <br />
          65 になります。
        </div>
      </div>
    </Stage>
  );
}
