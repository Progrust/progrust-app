// TODO: 誤りを直して、市民ホールの設定を 4 行出力するようにする
// TODO: 出力は、次の 4 行にする
// 座席の数: 300
// 座席の数の変数の大きさ: 4 バイト
// 階の数: 3
// 開館の時刻: 9 時
#include <stdio.h>

int main(void) {
    char seats = 300;
    int floors;
    const int opening_hour = 9;
    opening_hour = 10;

    // 4 行を出力する。%d の位置に整数の値が、%zu の位置に sizeof の結果が入る
    // （書式は C1-4「演算と printf の書式」で詳しく学ぶ）
    // 変更不可: 次の printf の 4 行は変えない
    printf("座席の数: %d\n", seats);
    printf("座席の数の変数の大きさ: %zu バイト\n", sizeof(seats));
    printf("階の数: %d\n", floors);
    printf("開館の時刻: %d 時\n", opening_hour);
    return 0;
}
