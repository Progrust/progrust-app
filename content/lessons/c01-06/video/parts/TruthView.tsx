// シーン truth（真と偽、bool）の見た目の部品。
//
// 見出しの下、左にコード（truth）、右の列の上の段に callout A と表（同じ位置で入れ替える。表の高さを空けておく）、
// 下の段に truth-output と callout B（同じ位置で入れ替える）を置く。まだ出していないもの（表の行を含む）は、
// 場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「条件では、0 が偽、0 以外が真になる」だけ（シーンの先頭）
//   2: ＋ コード（z1）
//   3: 7 行目の && にマーカー、＋ callout A（z2 の「&&」と「かつ」）
//   4: マーカーを 7 行目の stock に移す（z3 の「stock」）
//   5: callout A を表に入れ替える。表は見出しと 0 の行だけ（z4 の「0 なら偽」）
//   6: 表に 3 の行、続けて -1 の行を足す（z5 の「3 は真」と「負の値」）
//   7: ＋ truth-output（z5 の「残りの個数」）
//   8: 見出しを「bool は、真か偽かを表す型」に入れ替え、マーカーを 6 行目の bool に移す（z6 の「bool」）
//   9: マーカーを 1 行目の <stdbool.h> に移す（z7 の「1 行目」）
//  10: マーカーを消し、truth-output を callout B に入れ替える（z8 の「true」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -3）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4・8・9: マーカーを 12 フレームで描く。
//   状態 3・7: callout と出力が現れる（16 フレーム）。状態 5・10: 前のものが 8 フレームで消えてから、
//   同じ位置に次のものが現れる（16 フレーム）。状態 6: 行が 16 フレームで現れる。
//   状態 8: 見出しを入れ替える（8 フレームで消えてから、16 フレームで現れる）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  cameraAtY,
  inOut,
  pv,
  reveal,
  rowRule,
  Stage,
  SwapHeading,
  type Prog,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = cameraAtY(-3);

const MARKS: readonly (MarkSpec | undefined)[] = [
  undefined,
  undefined,
  undefined,
  { line: 7, text: "&&" },
  { line: 7, text: "stock" },
  { line: 7, text: "stock" },
  { line: 7, text: "stock" },
  { line: 7, text: "stock" },
  { line: 6, text: "bool" },
  { line: 1, text: "<stdbool.h>" },
  undefined,
];

// key: p のキー。from: 行を出す状態。
const ROWS = [
  { key: "r1", from: 5, value: "0", result: "偽" },
  { key: "r2", from: 6, value: "3", result: "真" },
  { key: "r3", from: 6, value: "-1", result: "真" },
];

// p（省ける）: 動きの進み具合。キーは code・calloutA・table・r1〜r3（表の行）・output・calloutB（現れる）、
// calloutAOut・outputOut（消える）、mark（マーカー）、headOut・headIn（見出し）。
export default function TruthView({ state, p }: { state: number; p?: Prog }) {
  const mark = MARKS[state];
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const table = at("table", 5);
  const headRule = rowRule(table);
  return (
    <Stage>
      <SwapHeading
        first="条件では、0 が偽、0 以外が真になる"
        second="bool は、真か偽かを表す型"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="truth"
          marks={mark ? [{ ...mark, progress: pv(p, "mark", 1) }] : []}
        />
      </div>
      <div className="pos-right stack">
        <div className="swap">
          <table className="truth-table">
            <thead style={reveal(table)}>
              <tr>
                <th className="col-value" style={headRule}>
                  値
                </th>
                <th style={headRule}>条件にすると</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r) => {
                const t = at(r.key, r.from);
                const rule = rowRule(t);
                return (
                  <tr key={r.key} style={reveal(t)}>
                    <td style={rule}>
                      <code>{r.value}</code>
                    </td>
                    <td style={rule}>{r.result}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div
            className="swap-over stack"
            style={inOut(at("calloutA", 3), at("calloutAOut", 5))}
          >
            <div className="callout info">
              「かつ」は <code>&amp;&amp;</code>、
              <br />
              「または」は <code>||</code>、
              <br />
              「でない」は <code>!</code> と書きます。
            </div>
          </div>
        </div>
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 10))}>
            <CodeBlock block="truth-output" />
          </div>
          <div className="swap-over stack">
            <div className="callout tip" style={reveal(at("calloutB", 10))}>
              <code>true</code> は 1、<code>false</code> は 0 です。
              <br />
              比べた結果も、
              <br />
              1 か 0 になります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
