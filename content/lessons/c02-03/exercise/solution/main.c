// 小テストの解答を採点して、大問ごとの得点と、最初に間違えた問題の番号を出力する
#include <stdio.h>
#include <string.h>

int sum_of(const int *points, int count);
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
    printf("配点の合計: %d 点\n", sum_of(points, total));

    char answer[21] = ""; // 1 人分の解答
    int number = 0;       // 何人目か
    while (scanf("%20s", answer) == 1) {
        number++;
        int part1 = score_of(key, answer, points, first); // 大問 1 の得点
        // 大問 2 は、先頭から first 個だけ進んだところから始まる
        int part2 = score_of(key + first, answer + first, points + first, total - first);
        printf("%d 人目: 大問1 %d 点, 大問2 %d 点, ", number, part1, part2);

        // 正解と違う文字か、解答の終わりまで、2 つのポインタを一緒に進める
        const char *a = answer;
        const char *k = key;
        while (*a != '\0' && *a == *k) {
            a++;
            k++;
        }
        if (*a == '\0') {
            printf("間違いなし\n");
        } else {
            int index = a - answer; // 最初に間違えた問題の添字
            printf("最初の間違い %d 問目\n", index + 1);
        }
    }
    return 0;
}

// 配点 points の、先頭から count 問分の合計を返す
int sum_of(const int *points, int count) {
    int sum = 0;
    for (int i = 0; i < count; i++) {
        sum = sum + points[i];
    }
    return sum;
}

// 正解 key と解答 answer を、先頭から count 問だけ比べて、得点を返す
int score_of(const char *key, const char *answer, const int *points, int count) {
    int score = 0;
    int correct = 0; // 正解した問題の数
    for (int i = 0; i < count; i++) {
        if (answer[i] == key[i]) {
            score = score + points[i];
            correct++;
        }
    }
    if (correct == count) {
        score = score + 5; // count 問に全部正解したときのボーナス
    }
    return score;
}
