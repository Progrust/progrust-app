// 駐車場の車ごとの時間と料金と、最後に、全部の車の料金の合計を出力する
#include <stdio.h>

int parking_fee(int minutes);
int use_coupon(int fee);
void print_time(int minutes);

int main(void) {
    int minutes = 0; // 止めた時間（分）
    int coupon = 0;  // 割引券（1 なら使う。0 なら使わない）
    int total = 0;   // 料金の合計（円）

    while (scanf("%d %d", &minutes, &coupon) == 2) {
        int fee = parking_fee(minutes);
        if (coupon == 1) {
            fee = use_coupon(fee);
        }
        total = total + fee;

        print_time(minutes);
        printf(": %d 円\n", fee);
    }

    printf("合計: %d 円\n", total);
    return 0;
}

// 止めた時間（分）から、割引前の料金を求めて返す
int parking_fee(int minutes) {
    int units = minutes / 30; // 30 分がいくつあるか
    if (minutes % 30 != 0) {
        units = units + 1;
    }

    int fee = units * 200;
    if (fee > 2000) {
        return 2000;
    }
    return fee;
}

// 割引券を使った後の料金を返す
int use_coupon(int fee) {
    if (fee < 300) {
        return 0;
    }
    return fee - 300;
}

// 止めた時間を「3 時間 0 分」の形で出力する（改行はしない）
void print_time(int minutes) {
    printf("%d 時間 %d 分", minutes / 60, minutes % 60);
}
