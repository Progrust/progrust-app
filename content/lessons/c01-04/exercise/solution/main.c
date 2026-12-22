// 配送センターの 1 日の集計を 5 行出力する
#include <stdio.h>

int main(void) {
    int packages = 400000;  // 1 日に届いた荷物の数
    int per_truck = 300;    // トラック 1 台に積む荷物の数
    int delivered = 250000; // 配達の済んだ荷物の数
    int grams = 8000;       // 荷物 1 個の重さ（グラム）
    char category = 'B';    // センターの区分（A・B・C のどれか）

    int trucks = packages / per_truck;
    // 満載のトラックに積みきれない荷物の数は、除算の余り
    int left = packages % per_truck;
    // int 同士の除算では小数が切り捨てられるので、除算の前に double にする
    double rate = (double)delivered / packages * 100;
    // 結果は int の範囲に収まらないので、乗算の前に long にする
    long weight = (long)packages * grams;

    printf("満載のトラック: %d 台\n", trucks);
    printf("積み残した荷物: %d 個\n", left);
    printf("配達の済んだ割合（パーセント）: %f\n", rate);
    printf("荷物の重さの合計: %ld グラム\n", weight);
    printf("センターの区分: %c\n", category);
    return 0;
}
