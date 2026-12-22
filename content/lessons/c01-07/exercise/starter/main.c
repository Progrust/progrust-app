// TODO: 関数 parking_fee と print_time を書き、途中まで書かれた部分の誤りも直して、
//       駐車場の車ごとの時間と料金と、最後に、全部の車の料金の合計を出力するようにする
// TODO: 出力は、次の形にする（行の数と金額は、入力によって変わる）
// 0 時間 40 分: 400 円
// 3 時間 0 分: 900 円
// 合計: 1300 円
#include <stdio.h>

// 割引券を使って、料金を 300 円安くする（0 円より安くはならない）
void use_coupon(int fee) {
    fee = fee - 300;
    if (fee < 0) {
        fee = 0;
    }
}

int main(void) {
    int minutes = 0; // 止めた時間（分）
    int coupon = 0;  // 割引券（1 なら使う。0 なら使わない）

    while (scanf("%d %d", &minutes, &coupon) == 2) {
        int total = 0; // 料金の合計（円）
        int fee = parking_fee(minutes);
        if (coupon == 1) {
            use_coupon(fee);
        }
        total = total + fee;

        print_time(minutes);
        printf(": %d 円\n", fee);
    }

    printf("合計: %d 円\n", total);
    return 0;
}

// TODO: 止めた時間（分）を受け取り、割引前の料金を返す関数 parking_fee を書く

// TODO: 止めた時間（分）を受け取り、「3 時間 0 分」の形で出力する関数 print_time を書く
//       改行は出力しない
