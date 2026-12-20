// テスト用のレッスン（tools/content-stills/stills.test.ts）の、合図を使ってしまった見た目の部品。
import { useCues } from "../../../../../../../../src/video";

export const states = 1;

export default function UsesCues({ state }: { state: number }) {
  const { at } = useCues();
  return (
    <div className="video-stage">
      {state} {at("c1")}
    </div>
  );
}
