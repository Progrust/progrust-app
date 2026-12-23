// 文字の配列の図の共通部品（array・length・walk・width）。c01-08 の配列の図と同じく、要素 1 つを角の箱 1 つにして
// 隙間なく横に並べ、箱の中に文字、箱の下に添字を置く。'\0' の箱（文字が "\0"）は、淡い塗りで文字の箱と見分ける。
// svg の中で使う。
import type { CSSProperties } from "react";
import { fade } from "./Stage";

const RX = 8;

// 図の中の 18px の補足。
export const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 添字（18px の補足の文字、等幅）。
const INDEX: CSSProperties = { ...NOTE, fontFamily: "var(--font-mono)" };

// '\0' の箱に書く文字（引用符は付けない）。
export const NUL = "\\0";

// 左上が (x, y) の、幅 w・高さ h の箱を chars の数だけ並べる。
// charT(i) は中の文字（'\0' では淡い塗りも）の現れ具合、indexT(i) は添字の現れ具合。添字は first から数える。
export function CharCells({
  x,
  y,
  w,
  h,
  chars,
  first = 0,
  charT,
  indexT,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  chars: readonly string[];
  first?: number;
  charT?: (i: number) => number;
  indexT?: (i: number) => number;
}) {
  const cells = chars.map((char, n) => ({
    char,
    i: first + n,
    left: x + n * w,
  }));
  const shown = (i: number) => (charT === undefined ? 1 : charT(i));
  return (
    <>
      {cells.map(({ char, i, left }) =>
        char !== NUL || shown(i) <= 0 ? null : (
          <rect
            key={`a${i}`}
            className="fill-accent"
            stroke="none"
            x={left}
            y={y}
            width={w}
            height={h}
            rx={RX}
            style={fade(shown(i))}
          />
        ),
      )}
      {cells.map(({ i, left }) => (
        <rect key={`b${i}`} x={left} y={y} width={w} height={h} rx={RX} />
      ))}
      {cells.map(({ char, i, left }) => (
        <g key={`v${i}`}>
          <text
            className={char === NUL ? "code fill-accent" : "code"}
            x={left + w / 2}
            y={y + h / 2}
            textAnchor="middle"
            dominantBaseline="central"
            style={fade(shown(i))}
          >
            {char}
          </text>
          <text
            className="fill-muted"
            x={left + w / 2}
            y={y + h + 18}
            textAnchor="middle"
            dominantBaseline="central"
            style={{ ...INDEX, ...fade(indexT === undefined ? 1 : indexT(i)) }}
          >
            {i}
          </text>
        </g>
      ))}
    </>
  );
}
