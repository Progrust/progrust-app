// TODO: 足りない部分を書き、途中まで書かれた部分の誤りも直して、
//       選手ごとの記録と、最多得点の選手を出力するようにする
// TODO: 出力は、次の形にする（内容は、入力によって変わる）
// 1 番 Aoki: 2 点 (ファウル 1 回)
// 2 番 Ito: 3 点 (退場)
// （同じ形で、4 番の選手まで続ける）
// 最多得点: Sato (5 点)
#include <stdio.h>

// 選手 1 人の記録
typedef struct {
    char name[16]; // 名前
    int points;    // 得点
    // TODO: ファウルの回数も持てるようにする
} Player;

// 選手に記録を 1 つ加える。value は、0 ならファウル、1〜3 なら得点を表す
void add_record(Player player, int value) {
    // TODO: ファウルと退場も扱えるようにする
    player.points = player.points + value;
}

// TODO: 選手 1 人の記録を 1 行出力する関数 print_player を書く

int main(void) {
    Player players[4] = {
        {"Aoki", 0},
        {"Ito", 0},
        {"Sato", 0},
        {"Mori", 0},
    };
    int number = 0; // 読んだ選手の番号
    int value = 0;  // 読んだ記録

    while (scanf("%d %d", &number, &value) == 2) {
        Player player = players[number - 1];
        add_record(player, value);
    }

    // TODO: 1 番から 4 番の選手まで順に、記録を 1 行ずつ出力する

    // TODO: 最多得点の選手を出力する

    return 0;
}
