// clang が見つからないときの案内
// （documents/spec/architecture/c-toolchain.md「見つからない場合」、
// design-system/progrust/components/Banner/README.md「導入のコマンドを示すとき」）。
// found のときは何も出さない。ボタンは置かず、URL も開かず、コマンドも実行しない。
import { TriangleAlert } from "lucide-react";
import type { ClangStatus } from "../commands/environment";

export function ClangBanner({
  clang,
  className,
}: {
  clang: ClangStatus | null;
  className?: string;
}) {
  if (clang === null || clang.status !== "not_found") {
    return null;
  }
  const classes =
    className === undefined ? "pg-banner" : `pg-banner ${className}`;
  return (
    <div className={classes} role="alert">
      <TriangleAlert
        className="pg-icon"
        aria-hidden="true"
        size={16}
        strokeWidth={2.2}
      />
      <p>
        <b>C のコンパイラ（clang）が見つかりません。</b>C
        の演習は実行・提出できません。ターミナルで{" "}
        <code className="pg-cmd">xcode-select --install</code> を実行して
        Command Line Tools を導入し、設定画面の「再検出」を押してください。
      </p>
    </div>
  );
}
