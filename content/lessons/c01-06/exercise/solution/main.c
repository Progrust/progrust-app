// IC カードの操作の番号を順に読み、操作ごとの結果と、最後に乗車のスタンプを出力する
#include <stdio.h>

int main(void) {
    int balance = 0; // カードの残高（円）
    int rides = 0;   // 乗った回数
    int op = 0;      // 操作の番号

    while (scanf("%d", &op) == 1) {
        // switch の中の break では繰り返しを抜けられないので、switch の前で調べる
        if (op == 0) {
            break;
        }

        int fare = 0; // 今回の運賃（円）。乗る操作でなければ 0 のまま
        switch (op) {
        case 1:
            balance = balance + 1000;
            printf("残高: %d 円\n", balance);
            break;
        case 2:
            fare = 200;
            break;
        case 3:
            fare = 250;
            break;
        default:
            printf("その操作はありません\n");
            break;
        }

        if (fare > 0) {
            if (balance >= fare) {
                balance = balance - fare;
                rides = rides + 1;
                printf("残高: %d 円\n", balance);
            } else {
                printf("残高が足りません\n");
            }
        }
    }

    printf("スタンプ: ");
    for (int i = 0; i < rides; i++) {
        printf("*");
    }
    printf("\n");
    return 0;
}
