// TODO: プログラムの誤りをすべて直して、どんな入力でも、番組表が正しく出力され、
//       メモリの誤りが起きないようにする
// TODO: 出力は、次の形にする（題名は、入力によって変わる）
// 1: morning_news (生放送)
// 2: jazz_time
// 3: 未定
// 4: 空き
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 番組表の枠 1 つ分
// 変更不可: この構造体のメンバーは変えない
typedef struct {
    char *title; // 番組の題名。同じ番組の枠は、同じ領域を指す。空いている枠なら NULL
    bool live;   // 生放送の番組なら true
} Slot;

char *copy_text(const char *text);
bool decide_title(Slot *slots, int index, const char *word);
void remove_program(Slot *slots, int index);
void print_slots(const Slot *slots, int count);
void free_slots(Slot *slots, int count);

int main(void) {
    Slot slots[6] = {{NULL, false}}; // 6 つとも、空いている枠で始める
    int operation = 0;               // 操作の番号
    while (scanf("%d", &operation) == 1) {
        int number = 0; // 枠の番号（1 から 6）
        if (operation == 1) {
            int length = 0; // 番組が使う枠の数
            scanf("%d %d", &number, &length);
            char *title = "未定";
            for (int i = 0; i < length; i++) {
                slots[number - 1 + i].title = title;
            }
        } else if (operation == 2) {
            char word[17] = "";
            scanf("%d %16s", &number, word);
            if (!decide_title(slots, number - 1, word)) {
                printf("メモリを確保できません\n");
                free_slots(slots, 6);
                return 1;
            }
        } else if (operation == 3) {
            scanf("%d", &number);
            remove_program(slots, number - 1);
        } else {
            print_slots(slots, 6);
        }
    }
    free_slots(slots, 6);
    return 0;
}

// 文字列 text を、ヒープに複製して返す。領域を確保できなければ NULL を返す
char *copy_text(const char *text) {
    char *copy = malloc(strlen(text) + 1);
    if (copy == NULL) {
        return NULL;
    }
    strcpy(copy, text);
    return copy;
}

// slots[index] の番組の題名を、word に決める。word の先頭が * なら、生放送の番組にして、
// * を除いた残りを題名にする。領域を確保できなければ、何も変えずに false を返す
bool decide_title(Slot *slots, int index, const char *word) {
    char *title = copy_text(word);
    if (title == NULL) {
        return false;
    }
    bool live = false;
    if (title[0] == '*') {
        live = true;
        title++;
    }
    free(slots[index].title);
    slots[index].title = title;
    slots[index].live = live;
    return true;
}

// slots[index] の番組を取りやめて、その番組の枠を空ける
void remove_program(Slot *slots, int index) {
    free(slots[index].title);
    slots[index].title = NULL;
    slots[index].live = false;
}

// 枠の番号の順に、番組の題名を 1 行ずつ出力する
void print_slots(const Slot *slots, int count) {
    for (int i = 0; i < count; i++) {
        if (slots[i].title == NULL) {
            printf("%d: 空き\n", i + 1);
        } else if (slots[i].live) {
            printf("%d: %s (生放送)\n", i + 1, slots[i].title);
        } else {
            printf("%d: %s\n", i + 1, slots[i].title);
        }
    }
}

// すべての番組の題名の領域を解放する
void free_slots(Slot *slots, int count) {
    for (int i = 0; i < count; i++) {
        free(slots[i].title);
        slots[i].title = NULL;
    }
}
