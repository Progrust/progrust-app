// カラオケ大会の採点の記録を読み、上位 5 組の順位表と、出場した組の数を出力する
#include <stdio.h>
#include <string.h>

// 順位表の 1 組
typedef struct {
    char name[13]; // 組の名前（12 文字まで。最後の 1 つは '\0' の分）
    int score;     // 点数（0 から 100）
} Entry;

int find_place(const Entry *top, int count, int score);
void insert_entry(Entry *top, int count, int place, const char *name, int score);
void make_bar(char *bar, int score);

int main(void) {
    Entry top[5] = {{"", 0}}; // 点数の高い順に並べた上位の組
    int count = 0;            // top に入っている組の数
    int total = 0;            // 出場した組の数
    char name[13] = "";
    int score = 0;

    while (scanf("%12s %d", name, &score) == 2) {
        total++;
        int place = find_place(top, count, score);
        if (place == 5) {
            continue; // 上位 5 組に入らない
        }
        insert_entry(top, count, place, name, score);
        if (count < 5) {
            count++;
        }
    }

    for (int i = 0; i < count; i++) {
        char bar[11] = ""; // 10 点ごとに * を 1 つ並べた棒（最大で 10 個と '\0'）
        make_bar(bar, top[i].score);
        printf("%d 位: %s %d 点 [%s]\n", i + 1, top[i].name, top[i].score, bar);
    }
    printf("出場: %d 組\n", total);
    return 0;
}

// score の組が入る位置（0 から始まる添字）を返す。同じ点数なら、先に出場した組の後ろにする
int find_place(const Entry *top, int count, int score) {
    int place = 0;
    while (place < count && top[place].score >= score) { // 添字が範囲の中かを先に調べる
        place++;
    }
    return place;
}

// place より後ろの組を 1 つずつ後ろへずらして、place に新しい組を入れる
void insert_entry(Entry *top, int count, int place, const char *name, int score) {
    int last = count; // 最後の組をずらす先
    if (last == 5) {
        last = 4; // いっぱいなら、5 位の組は順位表から外れる
    }
    for (int i = last; i > place; i--) {
        top[i] = top[i - 1];
    }
    top[place].score = score;
    strcpy(top[place].name, name);
}

// 10 点ごとに * を 1 つ並べた文字列を、bar に書き込む
void make_bar(char *bar, int score) {
    int length = score / 10;
    for (int i = 0; i < length; i++) {
        bar[i] = '*';
    }
    bar[length] = '\0';
}
