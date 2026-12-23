// バスケットボールの試合の、選手ごとの記録と、最多得点の選手を出力する
#include <stdio.h>

// 選手 1 人の記録
typedef struct {
    char name[16]; // 名前
    int points;    // 得点
    int fouls;     // ファウルの回数
} Player;

// 選手に記録を 1 つ加えた結果を返す。value は、0 ならファウル、1〜3 なら得点を表す
Player add_record(Player player, int value) {
    if (player.fouls == 5) {
        return player; // 退場した後の記録は数えない
    }
    if (value == 0) {
        player.fouls = player.fouls + 1;
    } else {
        player.points = player.points + value;
    }
    return player;
}

// 選手 1 人の記録を 1 行出力する
void print_player(int number, Player player) {
    if (player.fouls == 5) {
        printf("%d 番 %s: %d 点 (退場)\n", number, player.name, player.points);
    } else {
        printf("%d 番 %s: %d 点 (ファウル %d 回)\n",
               number, player.name, player.points, player.fouls);
    }
}

int main(void) {
    Player players[4] = {
        {"Aoki", 0, 0},
        {"Ito", 0, 0},
        {"Sato", 0, 0},
        {"Mori", 0, 0},
    };
    int number = 0; // 読んだ選手の番号
    int value = 0;  // 読んだ記録

    while (scanf("%d %d", &number, &value) == 2) {
        players[number - 1] = add_record(players[number - 1], value);
    }

    for (int i = 0; i < 4; i++) {
        print_player(i + 1, players[i]);
    }

    Player top = players[0]; // ここまで見た中で、得点が最も多い選手
    for (int i = 1; i < 4; i++) {
        if (players[i].points > top.points) {
            top = players[i];
        }
    }
    printf("最多得点: %s (%d 点)\n", top.name, top.points);
    return 0;
}
