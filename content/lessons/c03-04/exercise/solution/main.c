// ラジオの番組表を管理する。1 つの番組が、続いた枠をいくつも使うことがある
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 番組表の枠 1 つ分
typedef struct {
    char *title; // 番組の題名。同じ番組の枠は、同じ領域を指す。空いている枠なら NULL
    bool live;   // 生放送の番組なら true
} Slot;

char *copy_text(const char *text);
void replace_program(Slot *slots, int count, int index, char *title, bool live);
bool decide_title(Slot *slots, int count, int index, const char *word);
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
            char *title = copy_text("未定");
            if (title == NULL) {
                printf("メモリを確保できません\n");
                free_slots(slots, 6);
                return 1;
            }
            for (int i = 0; i < length; i++) {
                slots[number - 1 + i].title = title;
            }
        } else if (operation == 2) {
            char word[17] = "";
            scanf("%d %16s", &number, word);
            if (!decide_title(slots, 6, number - 1, word)) {
                printf("メモリを確保できません\n");
                free_slots(slots, 6);
                return 1;
            }
        } else if (operation == 3) {
            scanf("%d", &number);
            replace_program(slots, 6, number - 1, NULL, false);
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

// slots[index] と同じ番組の枠を、すべて title と live に替えてから、前の題名の領域を
// 1 回だけ解放する。title が NULL なら、その番組の枠は、すべて空く
void replace_program(Slot *slots, int count, int index, char *title, bool live) {
    char *old = slots[index].title;
    for (int i = 0; i < count; i++) {
        if (slots[i].title == old) {
            slots[i].title = title;
            slots[i].live = live;
        }
    }
    free(old); // 空いている枠なら old は NULL で、free は何もしない
}

// slots[index] の番組の題名を、word に決める。word の先頭が * なら、生放送の番組にして、
// * を除いた残りを題名にする。領域を確保できなければ、何も変えずに false を返す
bool decide_title(Slot *slots, int count, int index, const char *word) {
    bool live = word[0] == '*';
    if (live) {
        word++; // * を飛ばす。word は、解放しない配列を指している
    }
    char *title = copy_text(word);
    if (title == NULL) {
        return false;
    }
    replace_program(slots, count, index, title, live);
    return true;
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

// すべての番組の題名の領域を、1 回ずつ解放する
void free_slots(Slot *slots, int count) {
    for (int i = 0; i < count; i++) {
        replace_program(slots, count, i, NULL, false);
    }
}
