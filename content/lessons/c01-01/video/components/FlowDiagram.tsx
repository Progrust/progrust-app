// 「確保する」→「使う」→「解放する」の流れの図。シーン memory と c-manual で、同じ形・同じ位置に置く
// （同じ図だと分かるように）。c-manual では、「確保する」と「解放する」の下に補足「コードに書く」を添える。
//
// 箱は 3 つとも補助の箱（fill-accent）。矢印は既定の線の色で、線 3。
// 補足「コードに書く」は、補助の強調の文字（fill-accent。太さ 500）で、図の補足の書体（video-fig-note: 18 / 500）。
// 補足の行の高さは、補足を出さない memory でも取っておく（2 つのシーンで、図の下のブロックの位置をそろえるため）。
import { drawn, fade, pv, type Prog } from "./Stage";

const BOX_W = 200;
const BOX_H = 80;
const GAP = 104;
const PAD = 2;
const WIDTH = PAD * 2 + BOX_W * 3 + GAP * 2;
const HEIGHT = 128;
const LABELS = ["確保する", "使う", "解放する"];

const boxX = (i: number) => PAD + i * (BOX_W + GAP);
const MID_Y = PAD + BOX_H / 2;

// 図の幅と高さ（基準の px）。配置の計算に使う。
export const FLOW_SIZE = { width: WIDTH, height: HEIGHT };

export function FlowDiagram({
  boxes,
  notes = false,
  p,
}: {
  // 出す箱の数（0〜3）。2 つ目と 3 つ目の箱は、その前の矢印と一緒に出る。
  boxes: number;
  // 「確保する」と「解放する」の下に、補足「コードに書く」を出す。
  notes?: boolean;
  // 動きの進み具合（省ける）。キー: box0〜box2（箱の不透明度）、line1・line2（矢印の線を根元から描く）、
  // head1・head2（矢じり）、note0・note2（補足）。省いたキーは、boxes・notes から決めた動き終わりの値。
  p?: Prog;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width={WIDTH}
        height={HEIGHT}
        role="img"
        aria-label={
          notes
            ? "メモリの領域を確保し、使い、解放する流れ。確保と解放は、書く人がコードに書く"
            : "メモリの領域を確保し、使い、解放する流れ"
        }
      >
        {LABELS.map((label, i) => {
          const x = boxX(i);
          const arrowStart = x - GAP + 12;
          const arrowEnd = x - 12;
          const on = boxes > i ? 1 : 0;
          return (
            <g key={label}>
              {i > 0 && (
                <g>
                  <path
                    d={`M${arrowStart} ${MID_Y} L ${arrowEnd} ${MID_Y}`}
                    strokeWidth={3}
                    {...drawn(pv(p, `line${i}`, on))}
                  />
                  <path
                    d={`M${arrowEnd - 10} ${MID_Y - 8} L ${arrowEnd} ${MID_Y} L ${arrowEnd - 10} ${MID_Y + 8}`}
                    strokeWidth={3}
                    style={fade(pv(p, `head${i}`, on))}
                  />
                </g>
              )}
              <g style={fade(pv(p, `box${i}`, on))}>
              <rect
                className="fill-accent stroke-accent"
                x={x}
                y={PAD}
                width={BOX_W}
                height={BOX_H}
                rx={12}
              />
              <text
                className="fill-accent"
                x={x + BOX_W / 2}
                y={MID_Y}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {label}
              </text>
              </g>
            </g>
          );
        })}
        {[0, 2].map((i) => (
          <text
            key={`note${i}`}
            className="fill-accent"
            style={fade(pv(p, `note${i}`, notes ? 1 : 0))}
            x={boxX(i) + BOX_W / 2}
            y={PAD + BOX_H + 30}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={18}
            fontWeight={500}
          >
            コードに書く
          </text>
        ))}
      </svg>
    </figure>
  );
}
