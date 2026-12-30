// TODO: 足りない処理を書き、途中まで書かれた部分の誤りを直して、
//       振り付けの操作のたびに、動きの数と、容量と、動きごとの拍数を出力し、
//       最後に、拍数の合計を出力するようにする
// TODO: 出力は、操作のたびに次の 1 つ目の形の 1 行、最後に 2 つ目の形の 1 行にする
//       （数は、入力によって変わる）
// 動き 3 個 (容量 4): 8 8 4
// 合計 16 拍
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

// 振り付け。動きごとの拍数を、順に並べたもの
// 変更不可: この構造体のメンバーは変えない
typedef struct {
    int *beats;   // 拍数の並び
    int length;   // いま入っている動きの数
    int capacity; // 領域に入る動きの数（容量）
} Dance;

// 変更不可: reserve の、引数と戻り値の型は変えない
bool reserve(Dance *dance, int needed);
bool add_moves(Dance *dance, int count);
bool repeat_moves(Dance *dance, int count);
void print_dance(const Dance *dance);
int total_beats(const Dance *dance);

int main(void) {
    Dance dance = {NULL, 0, 0};
    int operation = 0; // 操作の番号
    int count = 0;     // 動きの数
    while (scanf("%d %d", &operation, &count) == 2) {
        bool ok = true;
        if (operation == 1) {
            ok = add_moves(&dance, count);
        } else if (operation == 2) {
            ok = repeat_moves(&dance, count);
        } else {
            // TODO: 末尾から count 個の動きを消す
        }
        if (!ok) {
            printf("メモリを確保できません\n");
            free(dance.beats);
            return 1;
        }
        print_dance(&dance);
    }
    printf("合計 %d 拍\n", total_beats(&dance));
    // TODO: 確保した領域を解放する
    return 0;
}

// 動きが全部で needed 個入るようにする。領域を広げられなければ false を返す
bool reserve(Dance *dance, int needed) {
    // TODO: 容量が足りないときだけ、決まりのとおりに容量を増やして、領域を広げる
    return true;
}

// count 個の動きの拍数を読み、末尾に加える。領域を広げられなければ false を返す
bool add_moves(Dance *dance, int count) {
    if (!reserve(dance, count)) {
        return false;
    }
    for (int i = 0; i < count; i++) {
        scanf("%d", &dance->beats[dance->length + i]);
    }
    dance->length = dance->length + count;
    return true;
}

// 末尾の count 個と同じ動きを、同じ順に、もう一度末尾に加える。領域を広げられなければ false を返す
bool repeat_moves(Dance *dance, int count) {
    // TODO: 末尾の count 個と同じ動きを、末尾に加える
    return true;
}

// 動きの数と、容量と、動きごとの拍数を、1 行で出力する
void print_dance(const Dance *dance) {
    printf("動き %d 個 (容量 %d):", dance->length, dance->capacity);
    for (int i = 0; i < dance->length; i++) {
        printf(" %d", dance->beats[i]);
    }
    printf("\n");
}

// いま入っている動きの、拍数の合計を返す
int total_beats(const Dance *dance) {
    int total = 0;
    for (int i = 0; i < dance->capacity; i++) {
        total = total + dance->beats[i];
    }
    return total;
}
