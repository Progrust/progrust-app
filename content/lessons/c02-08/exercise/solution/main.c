// アイスの味を 1 個ずつ読み、味ごとの個数と、味の名前をつないだ札を出力する
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 味 1 種類分の注文
typedef struct {
    char *flavor; // 味の名前
    int count;    // 個数
} Scoop;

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
            char *flavor = malloc(strlen(word) + 1);
            if (flavor == NULL) {
                printf("メモリを確保できません\n");
                free_scoops(scoops, kinds);
                return 1;
            }
            strcpy(flavor, word); // word は次の味で書き換わるので、中身を写しておく
            scoops[kinds].flavor = flavor;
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
    free(label);
    free_scoops(scoops, kinds);
    return 0;
}

// 名前が flavor の味を探して、その添字を返す。無ければ -1 を返す
int find_scoop(const Scoop *scoops, int kinds, const char *flavor) {
    for (int i = 0; i < kinds; i++) {
        if (strcmp(scoops[i].flavor, flavor) == 0) {
            return i;
        }
    }
    return -1;
}

// 味の名前を + でつないだ文字列を、ヒープに作って返す。領域を確保できなければ NULL を返す
char *make_label(const Scoop *scoops, int kinds) {
    int size = 1; // 終端の '\0' の分
    for (int i = 0; i < kinds; i++) {
        size = size + strlen(scoops[i].flavor);
        if (i > 0) {
            size++; // 名前の間の + の分
        }
    }
    char *label = malloc(size);
    if (label == NULL) {
        return NULL;
    }
    strcpy(label, ""); // 空の文字列にしてから、後ろにつないでいく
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
    for (int i = 0; i < kinds; i++) {
        free(scoops[i].flavor);
    }
}
