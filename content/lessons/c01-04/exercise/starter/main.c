// TODO: 誤りを直して、配送センターの 1 日の集計を 5 行出力するようにする
// TODO: 出力は、次の 5 行にする
// 満載のトラック: 1333 台
// 積み残した荷物: 100 個
// 配達の済んだ割合（パーセント）: 62.500000
// 荷物の重さの合計: 3200000000 グラム
// センターの区分: B
#include <stdio.h>

int main(void) {
    // 変更不可: 次の 5 つの変数に入れている値は変えない
    int packages = 400000;  // 1 日に届いた荷物の数
    int per_truck = 300;    // トラック 1 台に積む荷物の数
    int delivered = 250000; // 配達の済んだ荷物の数
    int grams = 8000;       // 荷物 1 個の重さ（グラム）
    char category = 'B';    // センターの区分（A・B・C のどれか）

    int trucks = packages / per_truck;
    int left = packages / per_truck;
    double rate = delivered / packages * 100;
    long weight = packages * grams;

    printf("満載のトラック: %d 台\n", trucks);
    printf("積み残した荷物: %d 個\n", left);
    printf("配達の済んだ割合（パーセント）: %f\n", rate);
    printf("荷物の重さの合計: %d グラム\n", weight);
    printf("センターの区分: %d\n", category);
    return 0;
}
