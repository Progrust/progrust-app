// シーン range（表せる値の範囲）の見た目の部品。
//
// 見出しの下に、型ごとの大きさと表せる範囲の表（型・大きさ・表せる範囲・符号）を置く。
// 行は、読み上げに合わせて上から 1 つずつ足す。「符号」の列（見出しのセルと各行のセル）は、r4 で出す。
// 型の列は、そろえるためにインラインコードにする。範囲は Apple の clang での値（ナレーションの r2 で「この環境の」と言う）。
// char が符号付きかどうかは環境で決まる（規格の「符号付き整数型」にも入らない）ので、char の行の「符号付き」には
// 「（この環境）」と添える（2 行になる）。
//
// 状態:
//   1: 見出し「大きさによって、表せる値の範囲が決まる」（r1。シーンの先頭から出ている）
//   2: ＋ 表の見出しの行（型・大きさ・表せる範囲）と char の行（r2）
//   3: ＋ int の行（r3 の「四バイトのイント」）
//   4: ＋ long の行（r3 の「八バイトのロング」）
//   5: ＋ 「符号」の列（見出しのセルと、int・long の行の「符号付き」が r4 の「符号付き整数」で、char の行の
//      「符号付き（この環境）」が r4 の「この環境のキャラも」で出る）
//   6: ＋ unsigned int の行（「符号なし」。r6 の「アンサインドイントは」）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1092（表の幅 1020）、y 64〜470 ほど。1.12 倍（幅で決まる）。
//   左右の余白をそろえ、下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2〜6: 行・列が現れる（16 フレーム、下から 16px）。状態 5 の列のセルは、上から 4 フレームずつずらす。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 11, y: -82, scale: 1.12 };

// thisEnv: 符号の有無が環境で決まる型（char）。「符号」のセルに「（この環境）」と添える。
type Row = {
  i: number;
  type: string;
  size: string;
  range: string;
  signed: boolean;
  thisEnv?: boolean;
};

const ROWS: Row[] = [
  { i: 1, type: "char", size: "1 バイト", range: "-128 〜 127", signed: true, thisEnv: true },
  { i: 2, type: "int", size: "4 バイト", range: "-2147483648 〜 2147483647", signed: true },
  {
    i: 3,
    type: "long",
    size: "8 バイト",
    range: "-9223372036854775808 〜 9223372036854775807",
    signed: true,
  },
  { i: 4, type: "unsigned int", size: "4 バイト", range: "0 〜 4294967295", signed: false },
];

// p（省ける）: 動きの進み具合。キーは head（表の見出しの行）、r1〜r4（行）、sign0〜sign3（「符号」の列の見出しと、
// char・int・long の行のセル）。
export default function RangeView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const head = pv(p, "head", state >= 2 ? 1 : 0);
  const rowP = (i: number) => pv(p, `r${i}`, state >= [2, 3, 4, 6][i - 1] ? 1 : 0);
  const signP = (k: number) => pv(p, `sign${k}`, state >= 5 ? 1 : 0);
  return (
    <Stage>
      <h1>大きさによって、表せる値の範囲が決まる</h1>
      <table className="range-table" style={reveal(head)}>
        <thead>
          <tr>
            <th className="col-type">型</th>
            <th className="col-size">大きさ</th>
            <th className="col-range">表せる範囲</th>
            <th className="col-sign" style={reveal(signP(0))}>
              符号
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.i} style={reveal(rowP(r.i))}>
              <td>
                <code>{r.type}</code>
              </td>
              <td>{r.size}</td>
              <td>{r.range}</td>
              <td style={r.signed ? reveal(signP(r.i)) : undefined}>
                {r.signed ? "符号付き" : "符号なし"}
                {r.thisEnv ? (
                  <>
                    <br />
                    （この環境）
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Stage>
  );
}
