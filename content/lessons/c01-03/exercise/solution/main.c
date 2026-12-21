// 市民ホールの設定を 4 行出力する
#include <stdio.h>

int main(void) {
    // 座席の数（300）は、この環境の char の範囲（-128〜127）に収まらないので、int にする
    int seats = 300;
    // 初期化していない変数の値は決まっていないので、宣言と同時に値を入れる
    int floors = 3;
    // 開館の時刻は書き換えない値なので、const を付けたままにする
    const int opening_hour = 9;

    // 4 行を出力する。%d の位置に整数の値が、%zu の位置に sizeof の結果が入る
    // （書式は C1-4「演算と printf の書式」で詳しく学ぶ）
    printf("座席の数: %d\n", seats);
    printf("座席の数の変数の大きさ: %zu バイト\n", sizeof(seats));
    printf("階の数: %d\n", floors);
    printf("開館の時刻: %d 時\n", opening_hour);
    return 0;
}
