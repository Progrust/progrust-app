// TODO: 途中まで書かれた部分の誤りを直し、足りない処理を書いて、
//       味ごとの個数と、味の名前をつないだ札を出力するようにする
// TODO: 出力は、味ごとに次の 1 つ目の形の 1 行、最後に 2 つ目の形の 1 行にする
//       （名前と数は、入力によって変わる）
// mint 2 個
// 札: mint+choco (10 文字)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 味 1 種類分の注文
// 変更不可: この構造体のメンバーは変えない
typedef struct {
    char *flavor; // 味の名前
    int count;    // 個数
} Scoop;

// 変更不可: 次の 3 つの関数の、引数と戻り値の型は変えない
int find_scoop(const Scoop *scoops, int kinds, const char *flavor);
char *make_label(const Scoop *scoops, int kinds);
void free_scoops(Scoop *scoops, int kinds);

int main(void) {
    Scoop scoops[10];   // 味は 10 種類まで
    int kinds = 0;      // いま入っている味の種類の数
    char word[21] = ""; // 読んだ味の名前
    while (scanf("%20s", word) == 1) {
        int index = find_scoop(scoops, kinds, word);
        if (index >= 0) {
            scoops[index].count++;
        } else {
            scoops[kinds].flavor = word;
            scoops[kinds].count = 1;
            kinds++;
        }
    }

    for (int i = 0; i < kinds; i++) {
        printf("%s %d 個\n", scoops[i].flavor, scoops[i].count);
    }
    char *label = make_label(scoops, kinds);
    if (label == NULL) {
        printf("メモリを確保できません\n");
        free_scoops(scoops, kinds);
        return 1;
    }
    printf("札: %s (%zu 文字)\n", label, strlen(label));
    // TODO: 確保した領域を、すべて解放する
    return 0;
}

// 名前が flavor の味を探して、その添字を返す。無ければ -1 を返す
int find_scoop(const Scoop *scoops, int kinds, const char *flavor) {
    for (int i = 0; i < kinds; i++) {
        if (scoops[i].flavor == flavor) {
            return i;
        }
    }
    return -1;
}

// 味の名前を + でつないだ文字列を、ヒープに作って返す。領域を確保できなければ NULL を返す
char *make_label(const Scoop *scoops, int kinds) {
    char *label = "";
    for (int i = 0; i < kinds; i++) {
        if (i > 0) {
            strcat(label, "+");
        }
        strcat(label, scoops[i].flavor);
    }
    return label;
}

// 先頭から kinds 種類の、味の名前の領域を解放する
void free_scoops(Scoop *scoops, int kinds) {
    // TODO: 味の名前の領域を、すべて解放する
}
