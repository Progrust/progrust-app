// CSP の違反の記録（documents/spec/non-functional/logging.md「CSP の違反」）。
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { startCspViolationLogging } from "./cspViolations";

type Call = { command: string; args: unknown };

let calls: Call[] = [];
let failing = false;

beforeEach(() => {
  calls = [];
  failing = false;
  mockIPC((command, args) => {
    calls.push({ command, args });
    if (failing) {
      throw new Error("失敗");
    }
    return null;
  });
});

afterEach(() => {
  clearMocks();
});

// securitypolicyviolation の出来事。jsdom には SecurityPolicyViolationEvent が無いので、Event に項目を足す。
function violation(effectiveDirective: string, blockedURI: string): Event {
  return Object.assign(new Event("securitypolicyviolation"), {
    effectiveDirective,
    blockedURI,
  });
}

it("起動すると log_csp_listening が 1 度呼ばれる", async () => {
  startCspViolationLogging(new EventTarget());
  await vi.waitFor(() => {
    expect(calls).toEqual([{ command: "log_csp_listening", args: {} }]);
  });
});

it("securitypolicyviolation が起きるたびに、log_csp_violation が effectiveDirective と blockedURI で呼ばれる", async () => {
  const target = new EventTarget();
  startCspViolationLogging(target);
  target.dispatchEvent(violation("media-src", "data"));
  target.dispatchEvent(
    violation("script-src-elem", "https://example.com/a.js"),
  );
  await vi.waitFor(() => {
    expect(
      calls.filter((call) => call.command === "log_csp_violation"),
    ).toEqual([
      {
        command: "log_csp_violation",
        args: { directive: "media-src", blocked_uri: "data" },
      },
      {
        command: "log_csp_violation",
        args: {
          directive: "script-src-elem",
          blocked_uri: "https://example.com/a.js",
        },
      },
    ]);
  });
});

it("document で起きた違反を受け取る", async () => {
  startCspViolationLogging();
  document.dispatchEvent(violation("img-src", "https://example.com/a.png"));
  await vi.waitFor(() => {
    expect(calls).toContainEqual({
      command: "log_csp_violation",
      args: { directive: "img-src", blocked_uri: "https://example.com/a.png" },
    });
  });
});

// 失敗を拾わないと、未処理の rejection になり、Vitest が実行を失敗にする。
it("呼び出しが失敗しても、無視する", async () => {
  failing = true;
  const target = new EventTarget();
  expect(() => {
    startCspViolationLogging(target);
    target.dispatchEvent(violation("media-src", "data"));
  }).not.toThrow();
  await vi.waitFor(() => {
    expect(calls.map((call) => call.command).sort()).toEqual([
      "log_csp_listening",
      "log_csp_violation",
    ]);
  });
  // 失敗した Promise の後始末が済むまで待つ。
  await new Promise((resolve) => setTimeout(resolve, 0));
});
