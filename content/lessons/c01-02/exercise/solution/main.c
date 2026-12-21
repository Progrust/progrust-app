// 図書館の休館のお知らせを 4 行出力する
#include <stdio.h>

int main(void) {
    // 見出しは 2 回の printf で 1 行にする（1 回目は改行しない）
    printf("【お知らせ】");
    printf("年末年始の休館日\n");
    printf("12月28日から1月4日まで休館します。\n");
    printf("返却はブックポストをご利用ください。\n");
    printf("1月5日から通常どおり開館します。\n");
    return 0;
}
