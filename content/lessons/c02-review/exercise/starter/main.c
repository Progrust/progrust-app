// TODO: 操作のとおりに貨物列車の車両をつなぎ替え、最後に、列車ごとの車両の数と重さの合計と
//       荷物の名前を出力するようにする。車両を切り離す操作では、その結果も出力する
// TODO: 出力は、次の形にする（行の数と内容は、入力によって変わる）
// west から coal (30 トン) を切り離しました
// west に coal の車両はありません
// east 3 両 150 トン: rice oil iron
#include <stdio.h>

int main(void) {
    int operation = 0; // 操作の番号
    while (scanf("%d", &operation) == 1) {
        char name[21] = "";  // 列車の名前
        char cargo[21] = ""; // 荷物の名前
        char other[21] = ""; // もう 1 本の列車の名前
        int weight = 0;      // 重さ（トン）
        if (operation == 1) {
            scanf("%20s %20s %d", name, cargo, &weight);
            // TODO: 列車 name の最後尾に、車両を 1 両つなぐ
            //       はじめて出てきた名前なら、新しい列車にする
        } else if (operation == 2) {
            scanf("%20s %20s", name, cargo);
            // TODO: 列車 name から、荷物が cargo の車両のうち、いちばん前の 1 両を切り離して、
            //       結果を 1 行出力する
        } else {
            scanf("%20s %20s", name, other);
            // TODO: 列車 other の車両をすべて、並びを変えずに、列車 name の最後尾につなぐ
        }
    }

    // TODO: 列車ごとに、車両の数と、重さの合計と、荷物の名前を 1 行で出力する

    // TODO: 確保した領域を、すべて解放する

    return 0;
}
