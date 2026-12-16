// CSP の違反の記録（documents/spec/non-functional/logging.md「CSP の違反」、ADR 0335）。
import { logCspListening, logCspViolation } from "./commands/settings";

// 呼び出しの失敗は無視する。invoke がその場で例外を投げても、拾って捨てる。
function ignoreFailure(call: () => Promise<unknown>): void {
  Promise.resolve()
    .then(call)
    .catch(() => {});
}

// ページの CSP の違反（securitypolicyviolation）の受け取りを始め、始めたことを log_csp_listening で 1 度記録する。
// 違反を受けるたびに、違反した指令（effectiveDirective）と拒否された読み込み先（blockedURI）を
// log_csp_violation で渡す。最初に読み込むモジュール（main.tsx）で、画面を描く前に呼ぶ。
// target は、違反を受け取るもの（アプリでは document）。
export function startCspViolationLogging(target: EventTarget = document): void {
  target.addEventListener("securitypolicyviolation", (event) => {
    const { effectiveDirective, blockedURI } =
      event as SecurityPolicyViolationEvent;
    ignoreFailure(() => logCspViolation(effectiveDirective, blockedURI));
  });
  ignoreFailure(logCspListening);
}
