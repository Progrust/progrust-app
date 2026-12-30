// TODO: 足りない部分を書き、途中まで書かれた部分の誤りも直して、
//       配点の合計と、1 人ごとの大問の得点と、最初に間違えた問題の番号を出力するようにする
// TODO: 出力は、次の形にする（数は、入力によって変わる）
// 配点の合計: 50 点
// 1 人目: 大問1 12 点, 大問2 48 点, 間違いなし
// 2 人目: 大問1 4 点, 大問2 33 点, 最初の間違い 3 問目
#include <stdio.h>
#include <string.h>

int sum_of(const int *points);
// 変更不可: score_of の、引数と戻り値の型は変えない
int score_of(const char *key, const char *answer, const int *points, int count);

int main(void) {
    char key[21] = ""; // 正解
    int first = 0;     // 大問 1 の問題の数
    scanf("%20s %d", key, &first);

    int total = strlen(key); // 問題の数
    int points[20] = {0};    // 配点
    for (int i = 0; i < total; i++) {
        scanf("%d", &points[i]);
    }
    printf("配点の合計: %d 点\n", sum_of(points));

    char answer[21] = ""; // 1 人分の解答
    int number = 0;       // 何人目か
    while (scanf("%20s", answer) == 1) {
        number++;
        int part1 = 0; // 大問 1 の得点
        int part2 = 0; // 大問 2 の得点
        // TODO: 関数 score_of を呼び出して、part1 と part2 を求める
        printf("%d 人目: 大問1 %d 点, 大問2 %d 点, ", number, part1, part2);

        // 正解と違う文字か、解答の終わりまで、2 つのポインタを一緒に進める
        const char *a = answer;
        const char *k = key;
        while (*a != '\0' && *a == *k) {
            a++;
            k++;
        }
        // TODO: 「間違いなし」か「最初の間違い 3 問目」の形で出力して、改行する
    }
    return 0;
}

// 配点 points の合計を返す
int sum_of(const int *points) {
    int count = sizeof(points) / sizeof(points[0]);
    int sum = 0;
    for (int i = 0; i < count; i++) {
        sum = sum + points[i];
    }
    return sum;
}

// TODO: 関数 score_of を書く
//       正解 key と解答 answer を、先頭から count 問だけ比べて、得点を返す
//       得点は、合っている問題の配点の合計で、count 問に全部正解なら 5 点を足す
