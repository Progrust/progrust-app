// 問題の生成に要るツール（claude・cargo）が見つからないときの案内。生成設定画面と生成問題一覧で使う
// （documents/spec/screens/generation-screens.md、ADR 0329）。
import { TriangleAlert } from "lucide-react";
import { openInstallGuide } from "../environment/installGuide";
import type { EnvironmentStatus } from "../commands/environment";
import { cargoUsable } from "../environment/useEnvironmentStatus";
import { useNavigation } from "../router";

/**
 * 生成に要るツールが見つからないかどうか。環境の状態を読み込む前（`null`）は、見つかっているとみなす。
 * `rustc` のバージョンが足りないだけのときは、Rust の演習と同じく、生成を止めない。
 */
export function generationToolsMissing(environment: EnvironmentStatus | null) {
  const noClaude = environment?.claude.status === "not_found";
  const noCargo = !cargoUsable(environment);
  return { noClaude, noCargo, unavailable: noClaude || noCargo };
}

/** 見つからないツールごとの案内。`what` は、できなくなること（「問題は生成できません。」など）。 */
export function GenerationToolBanners({
  noClaude,
  noCargo,
  what,
}: {
  noClaude: boolean;
  noCargo: boolean;
  what: string;
}) {
  const { navigate } = useNavigation();
  return (
    <>
      {noClaude && (
        <div className="pg-banner" role="alert">
          <TriangleAlert
            className="pg-icon"
            aria-hidden="true"
            size={16}
            strokeWidth={2.2}
          />
          <p>
            <b>Claude Code が見つかりません。</b>
            {what}
          </p>
          <button
            type="button"
            className="pg-btn pg-btn--sm pg-btn--outline"
            onClick={() => navigate({ name: "settings" })}
          >
            設定を開く
          </button>
        </div>
      )}
      {noCargo && (
        <div className="pg-banner" role="alert">
          <TriangleAlert
            className="pg-icon"
            aria-hidden="true"
            size={16}
            strokeWidth={2.2}
          />
          <p>
            <b>Rust ツールチェーンが見つかりません。</b>
            生成した問題を確かめられないため、{what}rustup
            の導入手順に従って導入してから、設定画面の「環境」で「再検出」してください。
          </p>
          <button
            type="button"
            className="pg-btn pg-btn--sm pg-btn--outline"
            onClick={openRustupGuide}
          >
            rustup の導入手順
          </button>
        </div>
      )}
    </>
  );
}

// rustup の導入手順を既定ブラウザで開く。開けなかったときは、画面には出さず、記録だけする。
function openRustupGuide() {
  openInstallGuide("cargo").catch((error: unknown) => {
    console.error("rustup の導入手順を開けなかった", error);
  });
}
