// 2 つの水差しで操作をした後の、水の量と、その合計と差を出力する
#include <stdio.h>

void read_capacities(int *red_max, int *blue_max);
void pour(int *from, int *to, int to_max);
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
        } else if (action == 5) {
            pour(&red, &blue, blue_max);
        } else if (action == 6) {
            pour(&blue, &red, red_max);
        }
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
    scanf("%d %d", red_max, blue_max); // どちらもポインタなので、そのまま渡す
}

// from の水を、from が空になるか、to がいっぱいになるまで、to に移す
void pour(int *from, int *to, int to_max) {
    int amount = to_max - *to; // 移す量。まず、to の空きと同じにする
    if (*from < amount) {
        amount = *from; // from の水が空きより少なければ、全部を移す
    }
    *from = *from - amount;
    *to = *to + amount;
}

// 2 つの水差しの水の量の、合計と差を求める
void summarize(const int *red, const int *blue, int *total, int *diff) {
    *total = *red + *blue;
    if (*red > *blue) {
        *diff = *red - *blue;
    } else {
        *diff = *blue - *red;
    }
}
