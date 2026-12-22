// 人数・泊数・食事の回数を読み込み、宿泊料金と支払い方を出力する
#include <stdio.h>

int main(void) {
    // 3 つのうち、いくつ読めたか（1 つも読まないうちに入力が終わったら -1）
    int count = 0;
    int fee = 0;   // 宿泊料金（円）
    int bills = 0; // 支払いに使う 10000 円札の枚数
    int rest = 0;  // 10000 円札で払いきれずに残る金額（円）

    // 読めなかった変数は書き換わらないので、1 で初期化しておく
    int people = 1;
    int nights = 1;
    int meals = 1;
    count = scanf("%d %d %d", &people, &nights, &meals);

    fee = people * nights * (6000 + 1000 * meals);
    bills = fee / 10000;
    rest = fee % 10000;

    printf("読み取りの結果: %d\n", count);
    printf("宿泊料金: %d 円\n", fee);
    printf("支払い: 10000 円札 %d 枚と %d 円\n", bills, rest);
    return 0;
}
