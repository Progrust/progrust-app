// TODO: プログラムの誤りをすべて直して、どんな入力でも、点数の高い順に上位 5 組までの
//       順位表と、出場した組の数が、正しく出力されるようにする
// TODO: 出力は、次の形にする（値は、入力によって変わる）
// 1 位: himawari 95 点 [*********]
// 2 位: sora 88 点 [********]
// 3 位: kaede 72 点 [*******]
// 出場: 3 組
#include <stdio.h>
#include <string.h>

// 順位表の 1 組
typedef struct {
    char name[12]; // 組の名前
    int score;     // 点数（0 から 100）
} Entry;

int find_place(const Entry *top, int score);
void insert_entry(Entry *top, int count, int place, const char *name, int score);
void make_bar(char *bar, int score);

int main(void) {
    Entry top[5] = {{"", 0}}; // 点数の高い順に並べた上位の組
    int count = 0;            // top に入っている組の数
    int total = 0;            // 出場した組の数
    char name[12] = "";
    int score = 0;

    while (scanf("%s %d", name, &score) == 2) {
        total++;
        int place = find_place(top, score);
        insert_entry(top, count, place, name, score);
        if (count < 5) {
            count++;
        }
    }

    for (int i = 0; i < count; i++) {
        char bar[10] = ""; // 10 点ごとに * を 1 つ並べた棒
        make_bar(bar, top[i].score);
        printf("%d 位: %s %d 点 [%s]\n", i + 1, top[i].name, top[i].score, bar);
    }
    printf("出場: %d 組\n", total);
    return 0;
}

// score の組が入る位置（0 から始まる添字）を返す。同じ点数なら、先に出場した組の後ろにする
int find_place(const Entry *top, int score) {
    int place = 0;
    while (top[place].score >= score) {
        place++;
    }
    return place;
}

// place より後ろの組を 1 つずつ後ろへずらして、place に新しい組を入れる
void insert_entry(Entry *top, int count, int place, const char *name, int score) {
    for (int i = count; i > place; i--) {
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
