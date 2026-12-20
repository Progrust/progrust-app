// シーン title（表紙）の見た目の部品。
//
// レッスン名（LessonTitle）とサブタイトルだけを置く。章の番号と章名は出さない（data-chapter-label を付けない）。
// 飾りを動かせるように、飾りは要素で描く（deco-as-elements。位置と色はテーマ CSS が決める）。
//
// 状態:
//   1: レッスン名とサブタイトル（シーンの先頭から出ている）
//
// 寄せ（Camera）: 寄せない（1 倍）。
//
// 動きの指示（LayoutTitle の「動かし方」の目安）:
//   章カラーの板は、上から 26 フレームで下りてくる。淡い板は 4 フレーム遅れて、下から 120px 上がりながら
//   26 フレームで現れる。板の中の 3 本の棒は、18 フレーム目から 4 フレームずつずらして、12 フレームで左から伸びる
//   （--bar-p）。レッスン名は 10 フレーム目から 20 フレームで、下から 28px 上がりながら現れる。サブタイトルは
//   18 フレーム目から 20 フレームで、20px。表示のあいだ、2 つの板をごくゆっくり（シーン全体で 10px）上下に
//   動かしてよい。t1・t2 では、ほかに画面を変えない。
import type { CSSProperties } from "react";
import { LessonTitle, NO_ZOOM, type CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 1;

export const camera: CameraView = NO_ZOOM;

// p（省ける）: 動きの進み具合。キーは deco（章カラーの板が下りてくる。0 で上の外、1 で元の位置）・soft（淡い板が
// 現れる。下から 120px）・bar0〜bar2（棒の伸び）・sub（サブタイトル）・drift（0〜1。2 つの板を上下にゆっくり動かす）。
// レッスン名（LessonTitle）は、style を受けないので、動きを足していない。
const DECO_FROM = -496;
const SOFT_FROM = 120;
const DRIFT = 10;

export default function TitleView({
  state: _state,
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
      <LessonTitle />
      <p style={reveal(pv(p, "sub", 1), 20)}>Rust の特徴と、C の演習の進め方</p>
    </Stage>
  );
}
