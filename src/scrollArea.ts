// スクロールする領域の ref に渡す。領域を表示したときにフォーカスを移し、クリックしなくても、
// Page Down・Space・矢印のキーで、その領域をスクロールできるようにする。
// 領域には tabIndex={-1} を付ける（Tab では止まらず、フォーカスだけを受ける）。
export function focusScrollArea(area: HTMLElement | null) {
  area?.focus({ preventScroll: true });
}
