// TODO: 途中まで書かれた部分の誤りを直し、足りない処理を書いて、
//       観察地点ごとに、報告の回数と、鳥ごとの羽数を出力するようにする
// TODO: 出力は、観察地点ごとに次の形の 1 行にする（数は、入力によって変わる）
// 地点 1 (報告 3 回): 7 0 7
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

// 観察地点 1 つ分の記録
// 変更不可: この構造体のメンバーは変えない
typedef struct {
    int kinds;   // 数える鳥の種類の数
    int reports; // 報告の回数
    int *counts; // 鳥ごとの羽数の並び
} Spot;

bool setup_spot(Spot spot, int kinds);
void add_report(Spot spot, int bird, int count);
void print_spot(const Spot *spot, int number);
void free_spots(Spot *spots, int spot_count);

int main(void) {
    int spot_count = 0; // 観察地点の数
    scanf("%d", &spot_count);

    // TODO: 観察地点の数だけ、Spot を入れる領域を用意する
    Spot *spots = NULL;

    for (int i = 0; i < spot_count; i++) {
        int kinds = 0;
        scanf("%d", &kinds);
        if (!setup_spot(spots[i], kinds)) {
            printf("メモリを確保できません\n");
            free_spots(spots, i); // 用意できた i 地点分だけを解放する
            return 1;
        }
    }

    int number = 0; // 地点の番号
    int bird = 0;   // 鳥の番号
    int count = 0;  // 羽数
    while (scanf("%d %d %d", &number, &bird, &count) == 3) {
        add_report(spots[number - 1], bird, count);
    }

    for (int i = 0; i < spot_count; i++) {
        print_spot(&spots[i], i + 1);
    }
    free_spots(spots, spot_count);
    return 0;
}

// 観察地点を、まだ報告の無い状態にする。領域を用意できなければ false を返す
bool setup_spot(Spot spot, int kinds) {
    spot.kinds = kinds;
    spot.reports = 0;
    // TODO: 鳥ごとの羽数を入れる領域を用意する
    spot.counts = NULL;
    return true;
}

// 観察地点に、報告を 1 回分加える。bird は鳥の番号、count は羽数
void add_report(Spot spot, int bird, int count) {
    spot.counts[bird - 1] = spot.counts[bird - 1] + count;
    spot.reports++;
}

// 観察地点の記録を、1 行で出力する。number は地点の番号
void print_spot(const Spot *spot, int number) {
    // TODO: 報告の回数と、鳥ごとの羽数を出力する
}

// 先頭から spot_count 地点分の羽数の領域と、spots の領域を解放する
void free_spots(Spot *spots, int spot_count) {
    // TODO: 確保した領域を、すべて解放する
}
