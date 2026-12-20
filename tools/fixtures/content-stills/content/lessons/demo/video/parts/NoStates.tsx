// テスト用のレッスン（tools/content-stills/stills.test.ts）の、状態の数を書き忘れた見た目の部品。
export default function NoStates({ state }: { state: number }) {
  return <div className="video-stage">{state}</div>;
}
