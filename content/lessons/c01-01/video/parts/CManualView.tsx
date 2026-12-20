// シーン c-manual（C の手動の管理）の見た目の部品。
//
// 見出しの下に流れの図（memory と同じ形・同じ位置）、その下に callout（warn）を置く。
// 位置を固定して組む（../lesson.css の flow-figure・flow-below。callout は memory の箇条書きと同じ位置）。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ 図（3 つの箱と矢印）
//   3: ＋ 補足「コードに書く」2 つ（「確保する」と「解放する」の下。章カラーの文字）
//   4: ＋ callout
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。memory と同じ値（図が同じ位置に映る）。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている。
//   状態 2: c1 の「確保して」で、3 つの箱を左から順に、6 フレームずつずらして出す（図の中の部品。12 フレーム、
//           不透明度だけ）。矢印は、その右の箱と一緒に、根元から描く（18 フレーム）。
//   状態 3: c1 の「コードに書きます」で、補足 2 つが現れる（左を先に、6 フレームずらす。12 フレーム、不透明度だけ）。
//   状態 4: c5 の「実行しても」で、callout が現れる（16 フレーム、下から 16px）。
//   c2・c3・c4 では画面を変えない。
import type { CameraView } from "../../../../../src/video";
import { FlowDiagram } from "../components/FlowDiagram";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 4;

export const camera: CameraView = { x: 12, y: -36, scale: 1.35 };

// p（省ける）: 動きの進み具合。キーは、図は FlowDiagram の p と同じ（box0〜box2・line1・line2・head1・head2・note0・note2）、
// callout は callout。
export default function CManualView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  return (
    <Stage>
      <h1>C では、解放を自分でコードに書く</h1>
      <div className="flow-figure">
        <FlowDiagram boxes={state >= 2 ? 3 : 0} notes={state >= 3} p={p} />
      </div>
      <div
        className="flow-below"
        style={reveal(pv(p, "callout", state >= 4 ? 1 : 0))}
      >
        <div className="callout warn">
          誤りがあってもコンパイルは通り、実行しても気づかないことがあります。
        </div>
      </div>
    </Stage>
  );
}
