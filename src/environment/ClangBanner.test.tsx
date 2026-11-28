import { render, screen } from "@testing-library/react";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, it } from "vitest";
import type { EnvironmentStatus } from "../commands/environment";
import { ClangBanner } from "./ClangBanner";
import { clangUsable } from "./useEnvironmentStatus";

afterEach(() => {
  clearMocks();
});

const FOUND = {
  status: "found",
  path: "/usr/bin/clang",
  version: "21.0.0",
} as const;
const NOT_FOUND = { status: "not_found", path: null, version: null } as const;

it("found のときは案内を出さない", () => {
  const { container } = render(<ClangBanner clang={FOUND} />);
  expect(container).toBeEmptyDOMElement();
});

it("not_found のときは xcode-select --install を .pg-cmd で示す。ボタンは置かず、URL を開かない", () => {
  const calls: string[] = [];
  mockIPC((command) => {
    calls.push(command);
    return null;
  });
  render(<ClangBanner clang={NOT_FOUND} />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("C のコンパイラ（clang）が見つかりません");
  expect(alert).toHaveTextContent("「再検出」");
  expect(screen.getByText("xcode-select --install")).toHaveClass("pg-cmd");
  expect(screen.queryByRole("button")).toBeNull();
  expect(calls).toEqual([]);
});

it("not_found のときだけ、C の演習を無効にする", () => {
  const status = (clang: EnvironmentStatus["clang"]) =>
    ({ clang }) as EnvironmentStatus;
  expect(clangUsable(null)).toBe(true);
  expect(clangUsable(status(FOUND))).toBe(true);
  expect(clangUsable(status(NOT_FOUND))).toBe(false);
});
