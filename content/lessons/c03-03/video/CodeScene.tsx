// 解放後の使用の図解。左にコード、右にスタックとヒープの図を置き、確保・解放・使い回し・解放後の読み取りを、
// ナレーションに合わせて見せる（コード + 図の左右の配置。1.16 倍に寄せる）。
// 図のアドレスは、実際の値の代わりに短い値（0x1000）で示す。
import type { CSSProperties } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  clamp01,
  CodeBlock,
  easeInOut,
  easeOut,
  enter,
  exit,
  FRAMES,
  progress,
  sceneOpacity,
  useCues,
  useLesson,
} from "../../../../src/video";

const VIEW = { x: 22, y: 0, scale: 1.16 };
const CODE_WIDTH = 544;
const FIGURE_LEFT = 72 + CODE_WIDTH + 32;
const FIGURE_WIDTH = 428;

// on で引き始め、off で消す（off を省くと消さない）マーカー・波線の進み具合。
function drawAt(frame: number, on: number, off?: number): number {
  const drawn = progress(frame, on, FRAMES.draw, easeOut);
  const erased =
    off === undefined ? 0 : progress(frame, off, FRAMES.exit + 2, easeOut);
  return clamp01(drawn - erased);
}

function rise(opacity: number, translateY: number): CSSProperties {
  return { opacity, transform: `translateY(${translateY}px)` };
}

// 見出しを出す・入れ替える。前の見出しが消え始めてから 6 フレーム後に、次の見出しが現れ始める。
function headingStyle(
  frame: number,
  inAt: number,
  outAt: number | null,
): CSSProperties {
  const shown = enter(frame, inAt, { rise: 14 });
  const hidden =
    outAt === null ? 0 : progress(frame, outAt, FRAMES.exit, easeOut);
  return {
    position: "absolute",
    left: 72,
    top: 64,
    opacity: Math.min(shown.opacity, 1 - hidden),
    transform: `translateY(${shown.translateY - 10 * hidden}px)`,
  };
}

// スタックのポインタの箱。変数名と、中身のアドレスを書く。
function PointerBox(props: {
  name: string;
  y: number;
  opacity: number;
  translateY: number;
}) {
  return (
    <g opacity={props.opacity} transform={`translate(0 ${props.translateY})`}>
      <rect
        className="fill-primary"
        x={16}
        y={props.y}
        width={148}
        height={80}
        rx={12}
        stroke="none"
      />
      <text
        className="code fill-on"
        x={36}
        y={props.y + 26}
        fontSize={18}
        dominantBaseline="central"
      >
        {props.name}
      </text>
      <text
        className="code fill-on"
        x={36}
        y={props.y + 56}
        dominantBaseline="central"
      >
        0x1000
      </text>
    </g>
  );
}

// ポインタの箱から、ヒープの領域へ引く矢印。
function Arrow(props: {
  fromY: number;
  toY: number;
  drawn: number;
  head: number;
  className: string;
  opacity?: number;
}) {
  const { fromY, toY } = props;
  return (
    <g opacity={props.opacity ?? 1}>
      <path
        className={props.className}
        d={`M164 ${fromY} C 212 ${fromY}, 224 ${toY}, 270 ${toY}`}
        strokeWidth={3}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - props.drawn}
        opacity={props.drawn > 0 ? 1 : 0}
      />
      <path
        className={props.className}
        d={`M262 ${toY - 8} L 272 ${toY} L 262 ${toY + 8}`}
        strokeWidth={3}
        opacity={props.head}
      />
    </g>
  );
}

export function CodeScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const { lessonNumber, lessonTitle } = useLesson();

  // 合図（文の開始からの秒）。
  const codeIn = at("c1", 0.05); // 「左のコードは」
  const line5Malloc = at("c2", 0.9); // 「マロックで」
  const heapIn = at("c2", 1.69); // 「ヒープに領域を確保し」
  const stackIn = at("c2", 4.56); // 「スタックにある」
  const scoreIn = at("c2", 5.3); // 「スコアに入れます」
  const line6 = at("c2", 7.38); // 「六行目で」
  const value80 = at("c2", 9.37); // 「八十を書き込みます」
  const line7 = at("c3", 0.05); // 「七行目でフリーすると」
  const freed = at("c3", 1.73); // 「領域は解放されます」
  const remains = at("c3", 6.34); // 「そのまま残ります」
  const dangling = at("c3b", 0.05); // 「解放された領域を、指したままのポインタを」
  const danglingWord = at("c3b", 3.15); // 「ダングリングポインタと呼びます」
  const line8 = at("c4", 0.05); // 「八行目のマロックは」
  const reused = at("c4", 3.08); // 「同じ領域を」
  const countIn = at("c4", 4.2); // 「カウントのために返すことがあります」
  const line9 = at("c4", 7.25); // 「九行目で」
  const value7 = at("c4", 8.71); // 「ななを書き込みます」
  const line10 = at("c5", 0.99); // 「アスタリスクスコアは」
  const reads = at("c5", 2.35); // 「スコアが指す先を読みます」
  const useAfterFree = at("c5", 5.04); // 「解放したあとの領域を読むので」

  const code = enter(frame, codeIn);

  // 図の部品。
  const heapArea = progress(frame, heapIn, 12, easeOut);
  const cellIn = progress(frame, heapIn + 6, 12, easeOut);
  const stackArea = progress(frame, stackIn, 12, easeOut);
  const scoreBox = enter(frame, scoreIn, { duration: 14, rise: 10 });
  const scoreDrawn = progress(frame, scoreIn + 8, FRAMES.lineDraw, easeInOut);
  const scoreHead = progress(frame, scoreIn + 22, 6, easeOut);
  const shown80 = progress(frame, value80, 12, easeOut);
  // 解放すると、領域は破線の「解放済み」になる。使い回されると、実線に戻る。
  const freedP = Math.min(
    progress(frame, freed, 14, easeOut),
    1 - progress(frame, reused, 14, easeOut),
  );
  const solidP = 1 - freedP;
  const countBox = enter(frame, countIn, { duration: 14, rise: 10 });
  const countDrawn = progress(frame, countIn + 8, FRAMES.lineDraw, easeInOut);
  const countHead = progress(frame, countIn + 22, 6, easeOut);
  const shown7 = progress(frame, value7, 12, easeOut);
  // 10 行目で読む矢印（score から領域へ）を、誤りの赤に替える。
  const wrongRead = progress(frame, reads, 12, easeOut);

  const calloutA = enter(frame, dangling);
  const calloutAOut = exit(frame, useAfterFree);
  const calloutB = enter(frame, useAfterFree + FRAMES.exit);
  const calloutBox: CSSProperties = {
    position: "absolute",
    left: 72,
    top: 462,
    maxWidth: CODE_WIDTH,
  };
  const markStyle = {
    "--mark-p": progress(frame, danglingWord, 14, easeOut),
  } as CSSProperties;

  return (
    <Camera {...VIEW}>
      <div
        className="video-stage"
        data-lesson-label={`${lessonNumber} ${lessonTitle}`}
        style={{ opacity: sceneOpacity(frame, durationInFrames) }}
      >
        <h1 style={headingStyle(frame, remains, reused)}>
          free した後も、ポインタにアドレスが残る
        </h1>
        <h1 style={headingStyle(frame, reused + 6, null)}>
          解放した領域は、次の確保で使い回される
        </h1>
        <div
          style={{
            position: "absolute",
            left: 72,
            top: 149,
            width: CODE_WIDTH,
            ...rise(code.opacity, code.translateY),
          }}
        >
          <CodeBlock
            block="main"
            marks={[
              {
                line: 5,
                text: "malloc",
                progress: drawAt(frame, line5Malloc, line6),
              },
              {
                line: 5,
                text: "score",
                progress: drawAt(frame, scoreIn, line6),
              },
              { line: 6, text: "80", progress: drawAt(frame, value80, line7) },
              { line: 7, text: "free", progress: drawAt(frame, line7, line8) },
              {
                line: 8,
                text: "malloc",
                progress: drawAt(frame, line8, line9),
              },
              {
                line: 8,
                text: "count",
                progress: drawAt(frame, countIn, line9),
              },
              { line: 9, text: "7", progress: drawAt(frame, value7, line10) },
            ]}
            errors={[
              { line: 10, text: "*score", progress: drawAt(frame, line10) },
            ]}
          />
        </div>
        <figure
          className="diagram"
          style={{
            position: "absolute",
            left: FIGURE_LEFT,
            top: 149,
            width: FIGURE_WIDTH,
          }}
        >
          <svg
            viewBox={`0 0 ${FIGURE_WIDTH} 280`}
            width={FIGURE_WIDTH}
            height={280}
            role="img"
            aria-label="score が指すヒープの領域を解放した後も、score にはアドレスが残り、次の確保で同じ領域が count に返される図"
          >
            {/* スタックとヒープの領域。ナレーションが触れるときに出す */}
            <g opacity={stackArea}>
              <rect
                className="fill-muted"
                x={0}
                y={0}
                width={180}
                height={280}
                rx={20}
                stroke="none"
              />
              <text className="fill-muted" x={20} y={32} fontSize={18}>
                スタック
              </text>
            </g>
            <g opacity={heapArea}>
              <rect
                className="fill-muted"
                x={244}
                y={0}
                width={184}
                height={280}
                rx={20}
                stroke="none"
              />
              <text className="fill-muted" x={264} y={32} fontSize={18}>
                ヒープ
              </text>
            </g>

            {/* ヒープの領域（整数 1 つ分）。解放済みは破線、使っているあいだは実線 */}
            <g opacity={cellIn}>
              <g opacity={solidP}>
                <rect
                  className="fill-accent stroke-accent"
                  x={276}
                  y={112}
                  width={128}
                  height={80}
                  rx={8}
                />
                <text
                  className="code fill-accent"
                  x={340}
                  y={152}
                  textAnchor="middle"
                  dominantBaseline="central"
                  opacity={Math.min(
                    shown80,
                    1 - progress(frame, freed, 8, easeOut),
                  )}
                >
                  80
                </text>
                <text
                  className="code fill-accent"
                  x={340}
                  y={152}
                  textAnchor="middle"
                  dominantBaseline="central"
                  opacity={shown7}
                >
                  7
                </text>
              </g>
              <g opacity={freedP}>
                <rect
                  className="fill-surface stroke-muted"
                  x={276}
                  y={112}
                  width={128}
                  height={80}
                  rx={8}
                  strokeDasharray="8 6"
                />
                <text
                  className="fill-muted"
                  x={340}
                  y={152}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={18}
                  fontWeight={500}
                >
                  解放済み
                </text>
              </g>
            </g>

            {/* score と count の箱。どちらも同じアドレスを持つ */}
            <PointerBox
              name="score"
              y={56}
              opacity={scoreBox.opacity}
              translateY={scoreBox.translateY}
            />
            <PointerBox
              name="count"
              y={168}
              opacity={countBox.opacity}
              translateY={countBox.translateY}
            />
            <Arrow
              fromY={96}
              toY={140}
              drawn={scoreDrawn}
              head={scoreHead}
              className="stroke-primary"
              opacity={1 - wrongRead}
            />
            <Arrow
              fromY={96}
              toY={140}
              drawn={scoreDrawn}
              head={scoreHead}
              className="stroke-ng"
              opacity={wrongRead}
            />
            <Arrow
              fromY={208}
              toY={164}
              drawn={countDrawn}
              head={countHead}
              className="stroke-primary"
            />
          </svg>
        </figure>
        <div
          className="callout info"
          style={{
            ...calloutBox,
            ...rise(
              Math.min(calloutA.opacity, calloutAOut.opacity),
              calloutA.translateY,
            ),
          }}
        >
          解放された領域を指したままのポインタを、
          <span className="mark" style={markStyle}>
            ダングリングポインタ
          </span>
          と呼びます。
        </div>
        <div
          className="callout ng"
          style={{
            ...calloutBox,
            ...rise(calloutB.opacity, calloutB.translateY),
          }}
        >
          解放した後の領域を読むのが、解放後の使用です。
        </div>
      </div>
    </Camera>
  );
}
