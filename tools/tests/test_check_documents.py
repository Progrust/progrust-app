#!/usr/bin/env python3
"""tools/check-documents.py のテスト。

実行（CI の check のジョブでも実行する。documents/spec/non-functional/testing.md「CI」）:
    python3 -I tools/tests/test_check_documents.py

一時ディレクトリに小さな OKF のバンドルを作り、スクリプトに渡して、決まりに合うバンドルでは指摘が出ないこと、
決まりに合わないところでは、その規則の指摘が出ることを確かめる。
標準ライブラリだけを使う。Python 3.9 以降で動く。
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from typing import Dict, List, Optional, Tuple

TOOLS_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(TOOLS_DIR, "check-documents.py")

# 決まりに合う、最小のバンドル。テストごとに、これを書き換えて使う。
VALID_BUNDLE: Dict[str, str] = {
    "index.md": (
        '---\nokf_version: "0.3"\ntitle: "テスト"\ndescription: "テストのバンドル"\n---\n\n'
        "# テスト\n\n"
        "* [仕様](spec/index.md) - 仕様\n"
        "* [ADR](decisions/index.md) - ADR\n"
        "* [運用ルール](conventions/index.md) - 運用ルール\n"
    ),
    "spec/index.md": "# 仕様\n\n* [仕様 A](a.md) - 仕様 A を定める。\n* [仕様 B](b.md) - 仕様 B を定める。\n",
    "spec/a.md": (
        '---\ntype: Specification\ntitle: "仕様 A"\ndescription: "仕様 A を定める。"\n---\n\n'
        "## 内容\n\n[仕様 B](b.md)「内容」に従う。\n\n```\n# spec/b.md\n```\n"
    ),
    "spec/b.md": '---\ntype: Specification\ntitle: "仕様 B"\ndescription: "仕様 B を定める。"\n---\n\n## 内容\n\n本文。\n',
    "decisions/index.md": "# ADR\n\n* [ADR 0001](0001-example.md) - 例を決める\n",
    "decisions/0001-example.md": (
        '---\ntype: Decision\ntitle: "ADR 0001"\ndescription: "例を決める"\n---\n\n'
        "- 日付: 2026-12-15\n- 関連仕様: [仕様 A](../spec/a.md)\n- 置き換え: なし\n"
    ),
    "conventions/index.md": "# 運用ルール\n\n* [ルール](rule.md) - ルールを定める。\n",
    "conventions/rule.md": (
        '---\ntype: Convention\ntitle: "ルール"\ndescription: "ルールを定める。"\n---\n\n'
        "[ADR 0001](../decisions/0001-example.md) と `decisions/0001-example.md` を参照する。\n"
    ),
}


class CheckDocumentsTest(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = os.path.realpath(tempfile.mkdtemp(prefix="check-documents-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.bundle = os.path.join(self.tmp, "documents")

    def write_bundle(self, changes: Optional[Dict[str, Optional[str]]] = None) -> None:
        """VALID_BUNDLE に changes を重ねて書く。値が None のファイルは書かない。"""
        files: Dict[str, Optional[str]] = dict(VALID_BUNDLE)
        files.update(changes or {})
        for rel, text in files.items():
            if text is None:
                continue
            path = os.path.join(self.bundle, rel)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text)

    def run_check(self, changes: Optional[Dict[str, Optional[str]]] = None) -> Tuple[int, List[Tuple[str, str]]]:
        """バンドルを書いて検査し、(終了コード, [(パス:行, 規則名)]) を返す。パスはバンドルのルートから。"""
        self.write_bundle(changes)
        result = subprocess.run(
            [sys.executable, "-I", SCRIPT, self.bundle],
            capture_output=True,
            text=True,
            cwd=self.tmp,
            check=False,
        )
        findings: List[Tuple[str, str]] = []
        for line in result.stdout.splitlines()[:-1]:  # 最後の行は件数
            location, rule, _ = line.split(": ", 2)
            findings.append((location.replace("documents/", "", 1), rule))
        return result.returncode, findings

    def assert_rule(self, findings: List[Tuple[str, str]], location: str, rule: str) -> None:
        self.assertIn((location, rule), findings)

    # ---- 指摘の無いバンドル --------------------------------------------------

    def test_a_valid_bundle_has_no_findings(self) -> None:
        code, findings = self.run_check()
        self.assertEqual(findings, [])
        self.assertEqual(code, 0)

    def test_a_missing_bundle_root_exits_with_2(self) -> None:
        result = subprocess.run(
            [sys.executable, "-I", SCRIPT, os.path.join(self.tmp, "none")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 2)

    # ---- spec-to-decision -----------------------------------------------------

    def test_spec_references_to_decisions_are_reported(self) -> None:
        code, findings = self.run_check({
            "spec/a.md": (
                '---\ntype: Specification\ntitle: "仕様 A"\n'
                'description: "仕様 A を定める（`decisions/0001-example.md`）。"\n---\n\n'
                "[ADR 0001](../decisions/0001-example.md) と [索引](../decisions/)。\n\n"
                "インライン `decisions/0001-example.md`。\n\n"
                "```\n# decisions/0001-example.md\n```\n"
            ),
            "spec/index.md": (
                "# 仕様\n\n* [仕様 A](a.md) - 仕様 A を定める（`decisions/0001-example.md`）。\n"
                "* [仕様 B](b.md) - 仕様 B を定める。\n"
            ),
        })
        self.assertEqual(code, 1)
        rules = [location for location, rule in findings if rule == "spec-to-decision"]
        # description のインラインコード、2 つのリンク、インラインコード、コードフェンス。
        self.assertEqual(
            sorted(rules),
            sorted(["spec/a.md:4", "spec/a.md:7", "spec/a.md:7", "spec/a.md:9", "spec/a.md:12"]),
        )

    def test_a_link_to_a_missing_adr_is_reported_by_both_rules(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": VALID_BUNDLE["spec/b.md"] + "\n[ADR 0009](../decisions/0009-none.md)\n",
        })
        self.assert_rule(findings, "spec/b.md:11", "link-target")
        self.assert_rule(findings, "spec/b.md:11", "spec-to-decision")

    def test_references_to_decisions_outside_spec_are_not_reported(self) -> None:
        # ADR から仕様へのリンク（VALID_BUNDLE の 0001）と、運用ルールから ADR への参照（rule.md）は指摘しない。
        _, findings = self.run_check()
        self.assertNotIn("spec-to-decision", [rule for _, rule in findings])

    def test_spec_links_to_other_spec_documents_are_not_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": VALID_BUNDLE["spec/b.md"] + "\n[仕様 A](a.md) と `spec/a.md`。\n",
        })
        self.assertEqual(findings, [])

    # ---- リンクとパス ---------------------------------------------------------

    def test_broken_links_and_bundle_paths_are_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": VALID_BUNDLE["spec/b.md"] + "\n[無い](c.md)、[外](../../x.md)、`spec/none.md`。\n",
        })
        self.assertEqual(
            sorted(findings),
            [("spec/b.md:11", "bundle-path"), ("spec/b.md:11", "link-target"), ("spec/b.md:11", "link-target")],
        )

    def test_links_with_other_schemes_are_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": VALID_BUNDLE["spec/b.md"] + "\n[外部](https://example.com) と [ファイル](file:///tmp/x)。\n",
        })
        self.assertEqual(findings, [("spec/b.md:11", "link-target")])

    # ---- frontmatter ------------------------------------------------------------

    def test_frontmatter_problems_are_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": '---\ntitle: "仕様 B"\ntype: Specification\ndescription: 仕様 B を定める。\n---\n\n本文。\n',
        })
        self.assert_rule(findings, "spec/b.md:3", "frontmatter-keys")
        self.assert_rule(findings, "spec/b.md:4", "string-value")

    def test_unknown_types_and_status_outside_decisions_are_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": (
                '---\ntype: Spec\ntitle: "仕様 B"\ndescription: "仕様 B を定める。"\n---\n\n本文。\n'
            ),
            "conventions/rule.md": (
                '---\ntype: Convention\ntitle: "ルール"\ndescription: "ルールを定める。"\nstatus: stable\n---\n\n本文。\n'
            ),
        })
        self.assert_rule(findings, "spec/b.md:2", "type-value")
        self.assert_rule(findings, "conventions/rule.md:5", "status-value")

    # ---- index.md ---------------------------------------------------------------

    def test_index_coverage_and_entry_text_are_reported(self) -> None:
        _, findings = self.run_check({
            "spec/index.md": "# 仕様\n\n* [違う名前](a.md) - 仕様 A を定める。\n",
        })
        self.assert_rule(findings, "spec/index.md:3", "index-entry-text")
        self.assert_rule(findings, "spec/index.md:1", "index-coverage")

    def test_a_directory_without_index_is_reported(self) -> None:
        _, findings = self.run_check({"spec/index.md": None})
        self.assertIn(("spec/", "index-missing"), findings)

    # ---- 本文の書き方 -----------------------------------------------------------

    def test_section_signs_footnotes_and_h1_are_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": VALID_BUNDLE["spec/b.md"] + "\n# 見出し\n\n§1 を見る[^1]。\n",
        })
        self.assert_rule(findings, "spec/b.md:11", "heading-level")
        self.assert_rule(findings, "spec/b.md:13", "section-sign")
        self.assert_rule(findings, "spec/b.md:13", "footnote")

    def test_an_unclosed_fence_is_reported(self) -> None:
        _, findings = self.run_check({
            "spec/b.md": VALID_BUNDLE["spec/b.md"] + "\n```\nコード\n",
        })
        self.assert_rule(findings, "spec/b.md:11", "fence-unclosed")

    def test_forbidden_file_names_are_reported(self) -> None:
        _, findings = self.run_check({"spec/Upper.md": VALID_BUNDLE["spec/b.md"], "spec/README.md": "# 説明\n"})
        rules = {rule for _, rule in findings}
        self.assertIn("file-name", rules)
        self.assertIn("file-kind", rules)


if __name__ == "__main__":
    unittest.main()
