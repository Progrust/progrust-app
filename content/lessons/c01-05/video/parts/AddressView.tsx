// シーン address（& を付ける理由）の見た目の部品。
//
// 見出しの下、左にコード（read。read のシーンと同じ位置で、シーンの先頭から出す）、右の列に、上から図と callout を
// 置く。図は、左に「scanf が受け取るもの」の列（上の段が steps、下の段が &steps）、右に変数 steps の箱。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「& を付けて、変数の場所を渡す」とコード（シーンの先頭）
//   2: 5 行目の &steps にマーカー（a1 の「&steps」）
//   3: ＋ 図の右の steps の箱（値 0）と補足「メモリの上の変数」（a1 の「メモリ」）
//   4: ＋ 左の列の見出し、上の段の語と箱「値 0」（a2）
//   5: ＋ 「× 書き込む先が分からない」（a3 の「どこに」）
//   6: ＋ 下の段の語と箱「steps の場所」（a4）
//   7: ＋ 矢印。steps の箱の値を 0 から 6200 に入れ替える（a4 の「そこに」と「6200」）
//   8: ＋ callout（a5。a6 では変えない）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: マーカーを 12 フレームで描く。状態 3〜6: 図の部品は不透明度だけで現れる（12 フレーム）。
//   状態 7: 矢印の線を 18 フレームで描く。0 が 8 フレームで消えてから、6200 が 12 フレームで現れる。
//   状態 8: callout が現れる（16 フレーム、下から 16px）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  cameraAtY,
  drawn,
  fade,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = cameraAtY(0);

// 図の寸法。
const W = 431;
const H = 274;
const BOX_W = 170;
const VAR_X = 281;
const VAR_W = 148.5;
// 下の段の箱と、右の steps の箱の上端と高さ（縦をそろえる）。
const LOW_Y = 198;
const LOW_H = 74;
const MID_Y = LOW_Y + LOW_H / 2;

// 図の中の 18px の補足。
const NOTE = { fontSize: 18, fontWeight: 500 } as const;

// p（省ける）: 動きの進み具合。キーは mark（マーカー）、variable（右の箱）、upper（左の列の見出しと上の段）、
// cross（×）、lower（下の段）、line・head（矢印）、zeroOut（0 が消える）、value（6200）、callout。
export default function AddressView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>&amp; を付けて、変数の場所を渡す</h1>
      <div className="pos-code">
        <CodeBlock
          block="read"
          marks={
            state >= 2
              ? [{ line: 5, text: "&steps", progress: pv(p, "mark", 1) }]
              : []
          }
        />
      </div>
      <div className="pos-right stack">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="steps と書くと値の 0 だけが渡り、&steps と書くと場所が渡るので、scanf が steps に 6200 を書き込める"
          >
            <g style={fade(at("upper", 4))}>
              <text x={0} y={14} dominantBaseline="central">
                scanf が受け取るもの
              </text>
              <text x={0} y={52} dominantBaseline="central" style={NOTE}>
                steps と書くと
              </text>
              <rect
                className="fill-accent stroke-accent"
                x={1}
                y={68}
                width={BOX_W - 2}
                height={60}
                rx={12}
              />
              <text
                className="fill-accent"
                x={BOX_W / 2}
                y={98}
                textAnchor="middle"
                dominantBaseline="central"
              >
                値 0
              </text>
            </g>
            <g style={fade(at("cross", 5))}>
              <path className="stroke-ng" d="M 3 141 l 14 14 M 17 141 l -14 14" strokeWidth={3} />
              <text className="fill-ng" x={26} y={148} dominantBaseline="central" style={NOTE}>
                書き込む先が分からない
              </text>
            </g>

            <g style={fade(at("variable", 3))}>
              <text
                x={VAR_X + VAR_W / 2}
                y={LOW_Y - 16}
                textAnchor="middle"
                dominantBaseline="central"
                style={NOTE}
              >
                メモリの上の変数
              </text>
              <rect
                className="stroke-primary"
                strokeWidth={3}
                x={VAR_X}
                y={LOW_Y}
                width={VAR_W}
                height={LOW_H}
                rx={12}
              />
              <text
                className="code"
                x={VAR_X + VAR_W / 2}
                y={LOW_Y + 22}
                textAnchor="middle"
                dominantBaseline="central"
              >
                steps
              </text>
            </g>
            <text
              className="code"
              x={VAR_X + VAR_W / 2}
              y={LOW_Y + 52}
              textAnchor="middle"
              dominantBaseline="central"
              style={fade(at("variable", 3) * (1 - at("zeroOut", 7)))}
            >
              0
            </text>
            <text
              className="code"
              x={VAR_X + VAR_W / 2}
              y={LOW_Y + 52}
              textAnchor="middle"
              dominantBaseline="central"
              style={fade(at("value", 7))}
            >
              6200
            </text>

            <g style={fade(at("lower", 6))}>
              <text x={0} y={LOW_Y - 16} dominantBaseline="central" style={NOTE}>
                &amp;steps と書くと
              </text>
              <rect
                className="fill-primary"
                stroke="none"
                x={0}
                y={LOW_Y}
                width={BOX_W}
                height={LOW_H}
                rx={12}
              />
              <text
                className="fill-on"
                x={BOX_W / 2}
                y={MID_Y}
                textAnchor="middle"
                dominantBaseline="central"
              >
                steps の場所
              </text>
            </g>
            <path
              className="stroke-primary"
              d={`M ${BOX_W + 6} ${MID_Y} H ${VAR_X - 6}`}
              strokeWidth={3}
              {...drawn(at("line", 7))}
            />
            <path
              className="stroke-primary"
              d={`M ${VAR_X - 14} ${MID_Y - 8} L ${VAR_X - 6} ${MID_Y} L ${VAR_X - 14} ${MID_Y + 8}`}
              strokeWidth={3}
              style={fade(at("head", 7))}
            />
          </svg>
        </figure>
        <div className="callout info" style={reveal(at("callout", 8))}>
          printf には値を、scanf には
          <br />
          変数の場所を渡します。
        </div>
      </div>
    </Stage>
  );
}
