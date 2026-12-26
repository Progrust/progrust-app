// twice・reuse・null の図の共通の配置（幅 431・高さ 256）。
// 中央の灰色の枠がヒープで、3 つの箱が mio の領域（左から 1〜3 ゲーム目）。左上が mio、左下が sora。
// 箱の列の下の言葉は、部品ごとに children で置く（UNDER_Y の 1 行）。
import type { ReactNode } from "react";
import {
  Cells,
  Figure,
  Note,
  Pointer,
  Region,
  type ArrowPath,
  type CellValue,
  type PointerState,
} from "./Diagram";

export const CELL_X = 140;
export const UNDER_Y = 180;

const CELL_Y = 112;
const CELL_W = 84;
const BOX_X = 84;

const MIO: ArrowPath = {
  from: [116, 24],
  line: "M 116 24 C 116 84 100 124 138 124",
  head: "M 129 116 L 138 124 L 129 132",
};
const SORA: ArrowPath = {
  from: [116, 232],
  line: "M 116 232 C 116 184 100 148 138 148",
  head: "M 129 140 L 138 148 L 129 156",
};

export function OneRegion({
  label,
  values,
  freed = 0,
  outline = 0,
  mio,
  sora,
  children,
}: {
  label: string;
  // 1 つ目の箱の値。
  values: readonly CellValue[];
  freed?: number;
  outline?: number;
  mio: PointerState;
  sora?: PointerState;
  children?: ReactNode;
}) {
  return (
    <Figure height={256} label={label}>
      <Region x={96} y={56} width={335} height={146} />
      <Note x={415} y={72} text="ヒープ" anchor="end" className="fill-muted" />
      <Note
        x={CELL_X + (CELL_W * 3) / 2}
        y={92}
        text="1〜3 ゲーム目の得点"
        anchor="middle"
      />
      <Cells
        x={CELL_X}
        y={CELL_Y}
        width={CELL_W}
        values={[values, [], []]}
        freed={freed}
        outline={outline}
      />
      {children}
      <Pointer name="mio" x={BOX_X} y={4} arrow={MIO} {...mio} />
      {sora === undefined ? null : (
        <Pointer name="sora" x={BOX_X} y={212} arrow={SORA} {...sora} />
      )}
    </Figure>
  );
}
