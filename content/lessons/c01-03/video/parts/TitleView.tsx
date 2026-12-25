// シーン title（表紙）の見た目の部品。
//
// レッスン名（LessonTitle）とサブタイトルを置く。章の番号と章名は出さない（data-chapter-label を付けない）。
// 飾りを動かせるように、飾りは要素で描く（deco-as-elements。位置と色はテーマ CSS が決める）。
//
// 状態:
//   1: レッスン名（シーンの先頭で現れる。t1 で読む）
//   2: ＋ サブタイトル（t2 の「型の大きさ」で出す）
//
// 寄せ（Camera）: 寄せない（1 倍）。
//
// 動きの指示（LayoutTitle の「動かし方」の目安）:
//   章カラーの板は、上から 26 フレームで下りてくる。淡い板は 4 フレーム遅れて、下から 120px 上がりながら
//   26 フレームで現れる。板の中の 3 本の棒は、18 フレーム目から 4 フレームずつずらして、12 フレームで左から伸びる
//   （--bar-p）。レッスン名は 10 フレーム目から 20 フレームで、下から 28px 上がりながら現れる。
//   サブタイトルは、t2 の合図で 20 フレームかけて、下から 20px 上がりながら現れる。
//   表示のあいだ、2 つの板をごくゆっくり（シーン全体で 10px）上下に動かす。
import type { CSSProperties } from "react";
import { LessonTitle, NO_ZOOM, type CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 2;

export const camera: CameraView = NO_ZOOM;

// p（省ける）: 動きの進み具合。キーは deco・soft・bar0〜bar2・title（レッスン名）・sub・drift（0〜1）。
const DECO_FROM = -496;
const SOFT_FROM = 120;
const DRIFT = 10;

export default function TitleView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const deco = pv(p, "deco", 1);
  const soft = pv(p, "soft", 1);
  const drift = pv(p, "drift", 0);
  return (
    <Stage layout="title" className="deco-as-elements">
      <div
        className="title-deco-soft"
        style={{
          opacity: soft,
          transform: `translateY(${(1 - soft) * SOFT_FROM + drift * DRIFT}px)`,
        }}
      />
      <div
        className="title-deco"
        style={{
          transform: `translateY(${(1 - deco) * DECO_FROM - drift * DRIFT}px)`,
        }}
      >
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="title-deco-bar"
            style={{ "--bar-p": pv(p, `bar${i}`, 1) } as CSSProperties}
          />
        ))}
      </div>
      <LessonTitle progress={pv(p, "title", 1)} />
      <p style={reveal(pv(p, "sub", state >= 2 ? 1 : 0), 20)}>
        型の大きさと範囲、初期化、<code>const</code>
      </p>
    </Stage>
  );
}
