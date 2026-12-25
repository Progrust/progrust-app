// テスト用の見た目の部品（tools/content-stills/stills.test.ts）。寄せで、ステージの左の外が映る。
import { Camera } from "../../../../../../../../src/video";

export const states = 1;

export default function OffStage() {
  return (
    <Camera x={-200}>
      <div className="video-stage" />
    </Camera>
  );
}
