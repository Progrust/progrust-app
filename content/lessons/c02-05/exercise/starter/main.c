// TODO: 途中まで書かれた部分の誤りを直し、足りない処理を書いて、
//       アンケートの設問ごとに、選択肢ごとの人数と、多数派の参加者の番号を出力するようにする
// TODO: 出力は、設問ごとに次の形にする（番号と人数は、入力によって変わる）
// 設問 1
// 1 番: 1 人
// 2 番: 3 人
// 3 番: 1 人
// 多数派: 2 3 5
#include <stdio.h>

int *count_answers(const int *answers, int people, int choices);
int most_chosen(const int *counts, int choices);

int main(void) {
    int people = 0; // 参加者の人数
    scanf("%d", &people);

    int answers[30] = {0}; // 1 つの設問への、全員の回答

    int number = 0;  // 何問目か
    int choices = 0; // 選択肢の数
    while (scanf("%d", &choices) == 1) {
        number++;
        for (int i = 0; i < people; i++) {
            scanf("%d", &answers[i]);
        }

        int *counts = count_answers(answers, people, choices);

        printf("設問 %d\n", number);
        for (int i = 0; i < choices; i++) {
            printf("%d 番: %d 人\n", i + 1, counts[i]);
        }

        // TODO: 多数派の参加者の番号を出力する
    }
    return 0;
}

// 選択肢ごとの人数を数え、その並びの先頭のアドレスを返す
int *count_answers(const int *answers, int people, int choices) {
    int counts[10] = {0};
    for (int i = 0; i < people; i++) {
        counts[answers[i] - 1]++;
    }
    return counts;
}

// いちばん多く選ばれた選択肢の番号を返す。同じ人数なら、番号の小さいほうを返す
// 変更不可: この関数は変えない
int most_chosen(const int *counts, int choices) {
    int most = 0;
    for (int i = 1; i < choices; i++) {
        if (counts[i] > counts[most]) {
            most = i;
        }
    }
    return most + 1;
}
