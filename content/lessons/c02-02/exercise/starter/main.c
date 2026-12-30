// TODO: 足りない部分を書き、途中まで書かれた部分の誤りも直して、
//       操作を終えた後の、水の量と、その合計と差を出力するようにする
// TODO: 出力は、次の形にする（数は、入力によって変わる）
// 赤: 5 L
// 青: 1 L
// 合計: 6 L
// 差: 4 L
#include <stdio.h>

// 変更不可: read_capacities の、引数と戻り値の型は変えない
void read_capacities(int *red_max, int *blue_max);
void summarize(const int *red, const int *blue, int *total, int *diff);

int main(void) {
    int red_max = 0;  // 赤い水差しに入る量
    int blue_max = 0; // 青い水差しに入る量
    read_capacities(&red_max, &blue_max);

    int red = 0;    // 赤い水差しの水の量
    int blue = 0;   // 青い水差しの水の量
    int action = 0; // 操作の番号
    while (scanf("%d", &action) == 1) {
        if (action == 1) {
            red = red_max;
        } else if (action == 2) {
            blue = blue_max;
        } else if (action == 3) {
            red = 0;
        } else if (action == 4) {
            blue = 0;
        }
        // TODO: 操作 5 と 6 も働くようにする（水を移す処理は、関数 pour に書く）
    }

    int total = 0; // 水の量の合計
    int diff = 0;  // 水の量の差
    summarize(&red, &blue, &total, &diff);
    printf("赤: %d L\n", red);
    printf("青: %d L\n", blue);
    printf("合計: %d L\n", total);
    printf("差: %d L\n", diff);
    return 0;
}

// 2 つの水差しに入る量を、標準入力から読む
void read_capacities(int *red_max, int *blue_max) {
    scanf("%d %d", &red_max, &blue_max);
}

// 2 つの水差しの水の量の、合計と差を求める
// TODO: 合計だけでなく、差も求める
void summarize(const int *red, const int *blue, int *total, int *diff) {
    *red = *red + *blue;
    *total = *red;
}
