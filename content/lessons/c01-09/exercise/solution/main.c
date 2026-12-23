// 英単語のしりとりの判定をして、単語ごとの得点と合計を出力する
#include <stdio.h>
#include <string.h>

// 単語の得点を返す。q・x・z は 1 文字 10 点、ほかの文字は 1 文字 1 点
int score_of(char word[]) {
    int score = 0;
    for (int i = 0; word[i] != '\0'; i++) {
        if (word[i] == 'q' || word[i] == 'x' || word[i] == 'z') {
            score = score + 10;
        } else {
            score = score + 1;
        }
    }
    return score;
}

int main(void) {
    char word[21] = ""; // 読んだ単語。20 文字と、終端の '\0' の分
    char last = '\0';   // 最後につながった単語の、最後の文字。'\0' は、まだ無いことを表す
    int total = 0;      // 合計の得点

    while (scanf("%20s", word) == 1) {
        if (last != '\0' && word[0] != last) {
            printf("%s: %c から始まっていません\n", word, last);
        } else {
            int score = score_of(word);
            printf("%s: %d 点\n", word, score);
            total = total + score;
            last = word[strlen(word) - 1];
        }
    }

    printf("合計: %d 点\n", total);
    return 0;
}
