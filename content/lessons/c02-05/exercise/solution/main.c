// アンケートの設問ごとに、選択肢ごとの人数と、多数派の参加者の番号を出力する
#include <stdio.h>
#include <stdlib.h>

int *count_answers(const int *answers, int people, int choices);
int most_chosen(const int *counts, int choices);

int main(void) {
    int people = 0; // 参加者の人数
    scanf("%d", &people);

    int *answers = malloc(people * sizeof(int)); // 1 つの設問への、全員の回答
    if (answers == NULL) {
        printf("メモリを確保できません\n");
        return 1;
    }

    int number = 0;  // 何問目か
    int choices = 0; // 選択肢の数
    while (scanf("%d", &choices) == 1) {
        number++;
        for (int i = 0; i < people; i++) {
            scanf("%d", &answers[i]);
        }

        int *counts = count_answers(answers, people, choices);
        if (counts == NULL) {
            printf("メモリを確保できません\n");
            free(answers);
            return 1;
        }

        printf("設問 %d\n", number);
        for (int i = 0; i < choices; i++) {
            printf("%d 番: %d 人\n", i + 1, counts[i]);
        }

        int most = most_chosen(counts, choices);
        printf("多数派:");
        for (int i = 0; i < people; i++) {
            if (answers[i] == most) {
                printf(" %d", i + 1);
            }
        }
        printf("\n");
        free(counts); // 次の設問では、新しい領域を使う
    }

    free(answers);
    return 0;
}

// 選択肢ごとの人数を数え、その並びの先頭のアドレスを返す
// 確保できなかったときは NULL を返す。使い終わったら、呼び出し元が free で解放する
int *count_answers(const int *answers, int people, int choices) {
    int *counts = calloc(choices, sizeof(int)); // 人数は、0 から数え始める
    if (counts == NULL) {
        return NULL;
    }
    for (int i = 0; i < people; i++) {
        counts[answers[i] - 1]++;
    }
    return counts;
}

// いちばん多く選ばれた選択肢の番号を返す。同じ人数なら、番号の小さいほうを返す
int most_chosen(const int *counts, int choices) {
    int most = 0;
    for (int i = 1; i < choices; i++) {
        if (counts[i] > counts[most]) {
            most = i;
        }
    }
    return most + 1;
}
