// タイピング大会の、席ごとのミスの回数と順位を出力する
#include <stdio.h>

// ミスが miss 回の人が何位かを返す。ミスがもっと少ない人の数に、1 を足した数になる
int rank_of(int misses[], int count, int miss) {
    int rank = 1;
    for (int i = 0; i < count; i++) {
        if (misses[i] != -1 && misses[i] < miss) {
            rank = rank + 1;
        }
    }
    return rank;
}

int main(void) {
    // 席ごとのミスの回数。1 番の席は misses[0] に入れる。-1 は、空席を表す
    int misses[8];
    int count = sizeof(misses) / sizeof(misses[0]); // 席の数
    int seat = 0; // 読んだ席の番号
    int miss = 0; // 読んだミスの回数

    for (int i = 0; i < count; i++) {
        misses[i] = -1;
    }

    while (scanf("%d %d", &seat, &miss) == 2) {
        if (seat < 1 || seat > count) {
            printf("%d 番の席はありません\n", seat);
        } else {
            misses[seat - 1] = miss;
        }
    }

    for (int i = 0; i < count; i++) {
        if (misses[i] == -1) {
            printf("%d 番の席: 空席\n", i + 1);
        } else {
            int rank = rank_of(misses, count, misses[i]);
            printf("%d 番の席: %d 回 (%d 位)\n", i + 1, misses[i], rank);
        }
    }
    return 0;
}
