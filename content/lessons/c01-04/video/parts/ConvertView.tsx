// シーン convert（代入での型変換）の見た目の部品。
//
// 見出しの下、左にコード（convert）、右の列に、上から実行結果（convert-output、2 行）と表を置く。
// 最後に、表を callout に入れ替える（同じ位置）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「値を入れるときにも、型の変換が起きる」（シーンの先頭。c1）
//   2: ＋ コード（c2）
//   3: 5 行目の length にマーカー。実行結果を出し、2 行目を淡くする（c3）
//   4: マーカーを 7 行目の views に移す。実行結果の 2 行目を戻し、1 行目を淡くする（c4）
//   5: ＋ 表の見出しの行（char の列は隠す）と、int の列の 3 行（c5）
//   6: ＋ 表の char の列（c6・c6b）
//   7: 状態 6 と同じ画面（c7）
//   8: 表を消し、同じ位置に callout。マーカーを消し、実行結果の淡さを戻す（c8）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4: マーカーを 12 フレームで描く。
//   状態 3: 実行結果が「3 になります」で現れ、続けて 2 行目を淡くする。状態 4: 「負の値」で淡くする行を入れ替える。
//   状態 5・6: 行とセルは、読み上げの言葉で 16 フレームで現れる。
//   状態 8: 表が 8 フレームで消えてから、callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  CAMERA,
  dimLines,
  fade,
  inOut,
  pv,
  reveal,
  rowRule,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = CAMERA;

export const OUT_LINES = [1, 2];

// 実行結果で、通常の濃さで残す行。
export function outKeep(state: number): number[] | undefined {
  if (state >= 8) return undefined;
  if (state >= 4) return [2];
  if (state >= 3) return [1];
  return undefined;
}

function markOf(state: number): { key: string; mark: MarkSpec } | undefined {
  if (state >= 8 || state < 3) return undefined;
  if (state >= 4) return { key: "mViews", mark: { line: 7, text: "views" } };
  return { key: "mLength", mark: { line: 5, text: "length" } };
}

const ROWS = [
  { head: "入れた値", int: "3000000000", char: "300", strong: false },
  { head: "表せる値の数", int: "4294967296", char: "256", strong: false },
  { head: "引いた結果", int: "-1294967296", char: "44", strong: true },
];

// p（省ける）: 動きの進み具合。キーは code・out・table・callout（現れる）、tableOut（消える）、
// mLength・mViews（マーカー）、r0〜r2（行）、ch（char の見出し）、ch0〜ch2（char の列のセル）。
// outDim（省ける）: 実行結果を淡くする度合い。
export default function ConvertView({
  state,
  p,
  outDim,
}: {
  state: number;
  p?: Prog;
  outDim?: Dim;
}) {
  const mark = markOf(state);
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const cell = (strong: boolean, value: string) =>
    strong ? <strong>{value}</strong> : value;
  return (
    <Stage>
      <h1>値を入れるときにも、型の変換が起きる</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="convert"
          marks={mark ? [{ ...mark.mark, progress: pv(p, mark.key, 1) }] : []}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("out", 3))}>
          <CodeBlock
            block="convert-output"
            lines={dimLines(OUT_LINES, outKeep(state), outDim)}
          />
        </div>
        <div style={{ position: "relative" }}>
          <table
            className="convert-table"
            style={inOut(at("table", 5), at("tableOut", 8))}
          >
            <thead>
              <tr>
                <th>入れる先の型</th>
                <th>
                  <code>int</code>
                </th>
                <th style={fade(at("ch", 6))}>
                  <code>char</code>
                </th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => {
                const t = at(`r${i}`, 5);
                const rule = rowRule(t);
                return (
                  <tr key={r.head} style={reveal(t)}>
                    <td style={rule}>{r.head}</td>
                    <td style={rule}>{cell(r.strong, r.int)}</td>
                    <td style={{ ...rule, ...fade(at(`ch${i}`, 6)) }}>
                      {cell(r.strong, r.char)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div
            className="callout warn"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              ...reveal(at("callout", 8)),
            }}
          >
            値が変わっても、
            <br />
            警告が出ないことがあります。
          </div>
        </div>
      </div>
    </Stage>
  );
}
