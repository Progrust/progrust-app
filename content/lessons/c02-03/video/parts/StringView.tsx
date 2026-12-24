// シーン string（文字列を char * で扱う）の見た目の部品。
//
// 左にコード（string。幅 580）、右の列に図（高さ 240）。図は、上の段が char の箱 7 つ（m・a・g・u・r・o・\0。
// 文字列リテラルには名前が無いので、配列の名前は書かない）、下の段がポインタの箱 3 つ（name・s・p。中にアドレス、
// 下に名前と関数の名前）。指す先の文字へ矢印を引く。図の下（y 412）で string-output → callout を入れ替える。
//
// 状態:
//   1: 見出し「文字列は、先頭の文字を指して扱う」だけ（シーンの先頭）
//   2: ＋ コード（g1 の「これは」）
//   3: 12 行目を残して淡くし、char * と "maguro" にマーカー。図の上の段、name の箱、0x2000 と矢印（g2）
//   4: マーカーを const に替える（g3 の「const」）
//   5: 13・3 行目を残し、name と const char *s にマーカー。s の箱と矢印。続けて 4 行目を残し、*p にマーカー、p の箱
//      （0x2000）と矢印（g4）
//   6: 5・6 行目を残し、*p != '\0' と p++ にマーカー。p の矢印の先が 1 文字ずつ \0 の箱まで進み、着いたら \0 の箱が
//      主役。p の箱の中は 0x2001〜0x2006 に変わる。最後の箱の上に 0x2006（g5）
//   7: 8 行目を残し、p - s にマーカー。0x2000 と 0x2006 の間に両向きの矢印と「6 文字」（g6 の「8 行目」と「文字数
//      です」）
//   8: マーカーを消し、13 行目を残す。string-output（g6 の「実行すると」）
//   9: 淡くしたのを戻し、string-output を callout（tip）に入れ替える（g7 の「先頭のアドレスだけ」）
//   10: （変えない。g8）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の部品は不透明度だけで現れる
//   （12 フレーム）。矢印は線を 18 フレームで描く。p の矢印の先は、1 文字につき 10 フレームで移し、間を少し置く。
//   箱の中のアドレスは、着くごとに切り替える。主役は 12 フレームで現れる。
import type { CSSProperties } from "react";
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { Diagram, UpArrow } from "../components/ArrayDiagram";
import {
  bodyCamera,
  dimLines,
  drawn,
  fade,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [12];
  if (state === 5) return [4];
  if (state === 6) return [5, 6];
  if (state === 7) return [8];
  if (state === 8) return [13];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mType", line: 12, text: "char *", from: 3, to: 3 },
  { key: "mLiteral", line: 12, text: '"maguro"', from: 3, to: 3 },
  { key: "mConst", line: 12, text: "const", from: 4, to: 4 },
  // 状態 5 の前半（13・3 行目）は、p（動きの進み具合）でだけ引く。部品だけを描くときは、後半の *p を引く。
  { key: "mCall", line: 13, text: "name", from: 0, to: 0 },
  { key: "mParam", line: 3, text: "const char *s", from: 0, to: 0 },
  { key: "mStart", line: 4, text: "*p", from: 5, to: 5 },
  { key: "mCond", line: 5, text: "*p != '\\0'", from: 6, to: 6 },
  { key: "mStep", line: 6, text: "p++", from: 6, to: 6 },
  { key: "mSub", line: 8, text: "p - s", from: 7, to: 7 },
];

const CHARS = ["m", "a", "g", "u", "r", "o", "\\0"];
const LAST = CHARS.length - 1;
const CELL_W = 59;
const CELL_H = 48;
const CELL_STEP = 65;
const CELL_Y = 28;
const BOX_W = 140;
const BOX_H = 48;
const BOX_Y = 140;
const BOX_X = [0, 155, 310];
const SMALL: CSSProperties = { fontSize: 18 };

const cellX = (i: number) => 1 + i * CELL_STEP;
// 先頭の文字に着く 3 本の矢印は、着く位置をこの幅ずつずらす（name は左、s は中央、p は右）。
const TIP_SHIFT = 19;
// p の矢印が着く位置。先頭の文字では右へずらし、次の文字へ進むあいだに中央へ戻す。
const pTip = (i: number) =>
  cellX(i) + CELL_W / 2 + (i < 1 ? (1 - i) * TIP_SHIFT : 0);

function PointerColumn({
  index,
  name,
  scope,
  address,
  t,
}: {
  index: number;
  name: string;
  scope: string;
  address: string;
  t: number;
}) {
  const x = BOX_X[index];
  const cx = x + BOX_W / 2;
  return (
    <g style={fade(t)}>
      <rect x={x} y={BOX_Y} width={BOX_W} height={BOX_H} rx={12} />
      <text
        className="code"
        x={cx}
        y={BOX_Y + BOX_H / 2}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {address}
      </text>
      <text
        className="code"
        x={cx}
        y={206}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {name}
      </text>
      <text
        className="code fill-muted"
        x={cx}
        y={229}
        textAnchor="middle"
        dominantBaseline="central"
        style={SMALL}
      >
        {scope}
      </text>
    </g>
  );
}

// ポインタの箱 index の上の辺から、文字の箱の下の辺（x = toX）への矢印。
function CharArrow({
  index,
  toX,
  line,
  head,
}: {
  index: number;
  toX: number;
  line: number;
  head: number;
}) {
  return (
    <UpArrow
      x1={BOX_X[index] + BOX_W / 2}
      y1={BOX_Y - 1}
      x2={toX}
      y2={CELL_Y + CELL_H + 3}
      line={line}
      head={head}
    />
  );
}

// 0x2000 と 0x2006 の間の、両向きの矢印と「6 文字」。
function Span({ t }: { t: number }) {
  return (
    <g className="stroke-accent" style={fade(t)}>
      <path d="M 186 12 L 76 12" strokeWidth={3} {...drawn(t)} />
      <path d="M 84 5 L 76 12 L 84 19" strokeWidth={3} />
      <path d="M 265 12 L 375 12" strokeWidth={3} {...drawn(t)} />
      <path d="M 367 5 L 375 12 L 367 19" strokeWidth={3} />
      <text
        x={225.5}
        y={12}
        textAnchor="middle"
        dominantBaseline="central"
        style={SMALL}
      >
        6 文字
      </text>
    </g>
  );
}

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut、MARKS の key、array（文字の段）・
// nameBox・address（0x2000）・nameLine・nameHead・sBox・sLine・sHead・pBox・pLine・pHead、pPos（p の矢印の先の
// 位置。0〜6）・pAt（p の箱の中の位置。0〜6 の整数）、last（\0 の箱の主役と 0x2006）、span（両向きの矢印と 6 文字）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function StringView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const pPos = pv(p, "pPos", state >= 6 ? LAST : 0);
  const pAt = pv(p, "pAt", state >= 6 ? LAST : 0);
  const last = at("last", 6);
  return (
    <Stage>
      <h1>文字列は、先頭の文字を指して扱う</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="string"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram
          height={240}
          label="name と s は文字列の先頭の文字を指し、p は 1 文字ずつ進んで、終わりの印まで 6 文字分離れる"
        >
          <g style={fade(at("array", 3))}>
            {CHARS.map((c, i) => (
              <g key={i}>
                <rect
                  x={cellX(i)}
                  y={CELL_Y}
                  width={CELL_W}
                  height={CELL_H}
                  rx={8}
                />
                <text
                  className={i === LAST ? "code fill-muted" : "code"}
                  x={cellX(i) + CELL_W / 2}
                  y={CELL_Y + CELL_H / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {c}
                </text>
              </g>
            ))}
          </g>
          {last > 0 ? (
            <rect
              className="stroke-primary"
              x={cellX(LAST)}
              y={CELL_Y}
              width={CELL_W}
              height={CELL_H}
              rx={8}
              strokeWidth={3}
              style={fade(last)}
            />
          ) : null}
          <text
            className="code fill-muted"
            x={cellX(0)}
            y={12}
            dominantBaseline="central"
            style={{ ...SMALL, ...fade(at("address", 3)) }}
          >
            0x2000
          </text>
          <text
            className="code fill-muted"
            x={cellX(LAST) + CELL_W}
            y={12}
            textAnchor="end"
            dominantBaseline="central"
            style={{ ...SMALL, ...fade(last) }}
          >
            0x2006
          </text>
          <Span t={at("span", 7)} />
          <PointerColumn
            index={0}
            name="name"
            scope="main"
            address="0x2000"
            t={at("nameBox", 3)}
          />
          <PointerColumn
            index={1}
            name="s"
            scope="length"
            address="0x2000"
            t={at("sBox", 5)}
          />
          <PointerColumn
            index={2}
            name="p"
            scope="length"
            address={`0x200${Math.round(pAt)}`}
            t={at("pBox", 5)}
          />
          <CharArrow
            index={0}
            toX={cellX(0) + CELL_W / 2 - TIP_SHIFT}
            line={at("nameLine", 3)}
            head={at("nameHead", 3)}
          />
          <CharArrow
            index={1}
            toX={cellX(0) + CELL_W / 2}
            line={at("sLine", 5)}
            head={at("sHead", 5)}
          />
          <CharArrow
            index={2}
            toX={pTip(pPos)}
            line={at("pLine", 5)}
            head={at("pHead", 5)}
          />
        </Diagram>
      </div>
      <div className="pos-right top-412">
        <div className="swap">
          <div style={inOut(at("output", 8), at("outputOut", 9))}>
            <CodeBlock block="string-output" />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("callout", 9))}>
              終わりの印があるので、
              <br />
              要素数を渡さなくても足ります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
