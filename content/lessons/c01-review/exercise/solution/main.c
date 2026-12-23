// 資源回収の記録を読み、箱ごとの回数と平均の重さと、受け取った重さの合計を出力する
#include <stdbool.h>
#include <stdio.h>

// 箱 1 つ分の記録
typedef struct {
    char name[21]; // 品目の名前。20 文字と、終端の '\0' の分
    int times;     // 受け取った回数
    int grams;     // 受け取った重さの合計（グラム）
} Box;

// 2 つの名前が同じかを返す
bool same_name(char a[], char b[]) {
    int i = 0;
    while (a[i] != '\0' && a[i] == b[i]) {
        i++;
    }
    // 違う文字か、a の終わりで止まる。b も同じところで終わっていれば、同じ名前
    return a[i] == b[i];
}

// 品目の箱の添字を返す。まだ箱が無ければ、-1 を返す
int find_box(Box boxes[], int used, char name[]) {
    for (int i = 0; i < used; i++) {
        if (same_name(boxes[i].name, name)) {
            return i;
        }
    }
    return -1;
}

int main(void) {
    Box boxes[5] = {0};
    int capacity = sizeof(boxes) / sizeof(boxes[0]); // 箱の数
    int used = 0;                                    // 使っている箱の数
    int total = 0;                                   // 受け取った重さの合計（グラム）

    // 読んだ品目の名前を入れる。回数と重さは、0 のまま変えない
    Box new_box = {"", 0, 0};
    int grams = 0; // 読んだ重さ（グラム）

    while (scanf("%20s %d", new_box.name, &grams) == 2) {
        int index = find_box(boxes, used, new_box.name);
        if (index == -1) {
            if (used == capacity) {
                printf("%s: 空いている箱がありません\n", new_box.name);
                continue;
            }
            index = used;
            boxes[index] = new_box;
            used = used + 1;
        }
        boxes[index].times = boxes[index].times + 1;
        boxes[index].grams = boxes[index].grams + grams;
        total = total + grams;
    }

    for (int i = 0; i < used; i++) {
        double average = (double)boxes[i].grams / boxes[i].times;
        printf("%d 番の箱: %s %d 回 (平均 %f グラム)\n",
               i + 1, boxes[i].name, boxes[i].times, average);
    }
    printf("合計: %d キロ %d グラム\n", total / 1000, total % 1000);
    return 0;
}
