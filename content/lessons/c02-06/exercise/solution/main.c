// 観察地点ごとに、報告の回数と、鳥ごとの羽数を出力する
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

// 観察地点 1 つ分の記録
typedef struct {
    int kinds;   // 数える鳥の種類の数
    int reports; // 報告の回数
    int *counts; // 鳥ごとの羽数の並び
} Spot;

bool setup_spot(Spot *spot, int kinds);
void add_report(Spot *spot, int bird, int count);
void print_spot(const Spot *spot, int number);
void free_spots(Spot *spots, int spot_count);

int main(void) {
    int spot_count = 0; // 観察地点の数
    scanf("%d", &spot_count);

    Spot *spots = malloc(spot_count * sizeof(Spot));
    if (spots == NULL) {
        printf("メモリを確保できません\n");
        return 1;
    }

    for (int i = 0; i < spot_count; i++) {
        int kinds = 0;
        scanf("%d", &kinds);
        if (!setup_spot(&spots[i], kinds)) {
            printf("メモリを確保できません\n");
            free_spots(spots, i); // 用意できた i 地点分だけを解放する
            return 1;
        }
    }

    int number = 0; // 地点の番号
    int bird = 0;   // 鳥の番号
    int count = 0;  // 羽数
    while (scanf("%d %d %d", &number, &bird, &count) == 3) {
        add_report(&spots[number - 1], bird, count);
    }

    for (int i = 0; i < spot_count; i++) {
        print_spot(&spots[i], i + 1);
    }
    free_spots(spots, spot_count);
    return 0;
}

// 観察地点を、まだ報告の無い状態にする。領域を用意できなければ false を返す
bool setup_spot(Spot *spot, int kinds) {
    spot->kinds = kinds;
    spot->reports = 0;
    spot->counts = calloc(kinds, sizeof(int)); // 羽数は、0 から数え始める
    return spot->counts != NULL;
}

// 観察地点に、報告を 1 回分加える。bird は鳥の番号、count は羽数
void add_report(Spot *spot, int bird, int count) {
    spot->counts[bird - 1] = spot->counts[bird - 1] + count;
    spot->reports++;
}

// 観察地点の記録を、1 行で出力する。number は地点の番号
void print_spot(const Spot *spot, int number) {
    printf("地点 %d (報告 %d 回):", number, spot->reports);
    for (int i = 0; i < spot->kinds; i++) {
        printf(" %d", spot->counts[i]);
    }
    printf("\n");
}

// 先頭から spot_count 地点分の羽数の領域と、spots の領域を解放する
void free_spots(Spot *spots, int spot_count) {
    for (int i = 0; i < spot_count; i++) {
        free(spots[i].counts); // メンバーの指す先を、先に解放する
    }
    free(spots);
}
