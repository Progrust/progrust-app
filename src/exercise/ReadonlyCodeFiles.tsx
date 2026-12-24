// 正解したコードを、読み取り専用のエディタで見せる部品（design-system/progrust/components/EditorFrame）。
// 「前回の正解コードを見る」のモーダルと、正解のモーダルの「提出したコード」が使う。
// エディタは、置いた領域いっぱいに広げ、縦も横もエディタの中だけでスクロールする（ADR 0379）。
import { useState } from "react";
import type { Language } from "../commands/content";
import type { DraftFiles } from "../commands/progress";
import { CodeEditor } from "../editor";
import { mainFileFor, tabOrder } from "./fileOps";

export function ReadonlyCodeFiles({
  files,
  language,
  fontSize,
  // 何のコードか（例: 「提出したコード」）。読み上げ用の名前に使う。
  name,
}: {
  files: DraftFiles;
  language: Language;
  fontSize: number;
  name: string;
}) {
  const [selected, setSelected] = useState(mainFileFor(language));
  const paths = tabOrder(files);
  const active = selected in files ? selected : paths[0];
  if (active === undefined) {
    return null;
  }
  return (
    <>
      <div
        className="pg-editor-bar"
        role="tablist"
        aria-label={`${name}のファイル`}
      >
        {paths.map((path) => (
          <button
            key={path}
            type="button"
            className="pg-filetab"
            role="tab"
            aria-selected={path === active}
            onClick={() => setSelected(path)}
          >
            {path}
          </button>
        ))}
      </div>
      <div className="exercise-editor">
        <CodeEditor
          language={language}
          value={files[active] ?? ""}
          readOnly
          showHorizontalScrollbar
          fontSize={fontSize}
          ariaLabel={`${name} ${active}`}
        />
      </div>
    </>
  );
}
