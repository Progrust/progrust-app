// 宅配ロッカーの荷物を管理する。荷物の領域は、いつも 1 つの場所だけが所有する
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 荷物 1 つ分。name と構造体を、別々にヒープに確保する
typedef struct {
    char *name; // 宛名（ヒープの領域）
    int weight; // 重さ（kg）
} Parcel;

// 宅配ロッカー。入っている荷物は、ロッカーが所有する
typedef struct {
    Parcel *boxes[5]; // 荷物へのポインタを 5 つ並べた配列。n 番の箱は boxes[n - 1]。空なら NULL
} Locker;

// 荷物を作って返す。name は借りるだけで、複製して持つ。荷物は、呼び出し元が所有する。
// 領域を確保できなければ NULL を返す
Parcel *new_parcel(const char *name, int weight);

// new_parcel で作った荷物の所有を受け取り、宛名も含めてすべて解放する
void free_parcel(Parcel *parcel);

// 荷物を n 番の箱に入れて、true を返す。荷物は、ロッカーが所有する。
// 箱が使用中なら、何もせずに false を返す。荷物は、呼び出し元が所有したままになる
bool put_parcel(Locker *locker, int n, Parcel *parcel);

// n 番の箱から荷物を取り出して返す。荷物は、呼び出し元が所有する。箱が空なら NULL を返す
Parcel *take_parcel(Locker *locker, int n);

// いちばん重い荷物を返す。荷物は貸すだけで、ロッカーが所有したままになる。
// 同じ重さなら、番号の小さい箱の荷物を返す。荷物が 1 つも無ければ NULL を返す
Parcel *find_heaviest(const Locker *locker);

// 荷物の宛名と重さを、1 行に出力する。荷物は借りるだけ
void print_parcel(const Parcel *parcel);

// すべての箱の中身を出力する。ロッカーは借りるだけ
void print_locker(const Locker *locker);

// ロッカーに残っている荷物を、すべて解放する
void free_locker(Locker *locker);

int main(void) {
    Locker locker = {{NULL, NULL, NULL, NULL, NULL}};
    int operation = 0; // 操作の番号
    while (scanf("%d", &operation) == 1) {
        int n = 0; // 箱の番号（1 から）
        if (operation == 1) {
            char name[21] = "";
            int weight = 0;
            scanf("%d %20s %d", &n, name, &weight);
            Parcel *parcel = new_parcel(name, weight);
            if (parcel == NULL) {
                printf("メモリを確保できません\n");
                free_locker(&locker);
                return 1;
            }
            if (!put_parcel(&locker, n, parcel)) {
                printf("%d 番は使用中です\n", n);
                free_parcel(parcel); // 入らなかった荷物は、main が所有したまま
            }
        } else if (operation == 2) {
            scanf("%d", &n);
            Parcel *parcel = take_parcel(&locker, n);
            if (parcel == NULL) {
                printf("%d 番は空です\n", n);
            } else {
                printf("受け取り: ");
                print_parcel(parcel);
                free_parcel(parcel);
            }
        } else if (operation == 3) {
            int to = 0; // 移す先の箱の番号
            scanf("%d %d", &n, &to);
            Parcel *parcel = take_parcel(&locker, n);
            if (parcel == NULL) {
                printf("%d 番は空です\n", n);
            } else if (!put_parcel(&locker, to, parcel)) {
                printf("%d 番は使用中です\n", to);
                put_parcel(&locker, n, parcel); // 取り出したばかりの箱なので、必ず入る
            }
        } else if (operation == 4) {
            Parcel *parcel = find_heaviest(&locker);
            if (parcel == NULL) {
                printf("荷物はありません\n");
            } else {
                printf("いちばん重い荷物: ");
                print_parcel(parcel); // 借りているだけなので、解放しない
            }
        } else {
            print_locker(&locker);
        }
    }
    free_locker(&locker);
    return 0;
}

Parcel *new_parcel(const char *name, int weight) {
    Parcel *parcel = malloc(sizeof(Parcel));
    if (parcel == NULL) {
        return NULL;
    }
    parcel->name = malloc(strlen(name) + 1);
    if (parcel->name == NULL) {
        free(parcel);
        return NULL;
    }
    strcpy(parcel->name, name);
    parcel->weight = weight;
    return parcel;
}

void free_parcel(Parcel *parcel) {
    free(parcel->name);
    free(parcel);
}

bool put_parcel(Locker *locker, int n, Parcel *parcel) {
    if (locker->boxes[n - 1] != NULL) {
        return false;
    }
    locker->boxes[n - 1] = parcel;
    return true;
}

Parcel *take_parcel(Locker *locker, int n) {
    Parcel *parcel = locker->boxes[n - 1];
    locker->boxes[n - 1] = NULL; // 荷物を手放したので、箱を空にする
    return parcel;
}

Parcel *find_heaviest(const Locker *locker) {
    Parcel *heaviest = NULL;
    for (int i = 0; i < 5; i++) {
        Parcel *parcel = locker->boxes[i];
        if (parcel == NULL) {
            continue;
        }
        if (heaviest == NULL || parcel->weight > heaviest->weight) {
            heaviest = parcel;
        }
    }
    return heaviest;
}

void print_parcel(const Parcel *parcel) {
    printf("%s %d kg\n", parcel->name, parcel->weight);
}

void print_locker(const Locker *locker) {
    for (int i = 0; i < 5; i++) {
        printf("%d: ", i + 1);
        if (locker->boxes[i] == NULL) {
            printf("空き\n");
        } else {
            print_parcel(locker->boxes[i]);
        }
    }
}

void free_locker(Locker *locker) {
    for (int i = 0; i < 5; i++) {
        if (locker->boxes[i] != NULL) {
            free_parcel(locker->boxes[i]);
            locker->boxes[i] = NULL;
        }
    }
}
