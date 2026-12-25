// 天文台の 3 台の望遠鏡が、どの天体を観測しているかを管理する
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 観測する天体 1 つ分のノード
typedef struct Target {
    char name[16];       // 天体の名前
    int minutes;         // 観測にかかる時間（分）
    struct Target *next; // 次の天体
} Target;

// 望遠鏡 1 台分
typedef struct {
    Target *target; // 向けている天体。待機中なら NULL
} Telescope;

Target *make_target(const char *name, int minutes);
Target *find_target(Target *head, const char *name);
Target *remove_target(Target *head, Target *target);
void release_telescopes(Telescope *telescopes, int count, const Target *target);
void print_telescopes(const Telescope *telescopes, int count);
void free_targets(Target *head);

int main(void) {
    Telescope telescopes[3] = {{NULL}, {NULL}, {NULL}};
    Target *head = NULL; // 観測の予定の一覧。1 つも無ければ NULL
    int operation = 0;   // 操作の番号
    while (scanf("%d", &operation) == 1) {
        char name[16] = "";
        int number = 0; // 望遠鏡の番号（1 から 3）
        if (operation == 1) {
            int minutes = 0;
            scanf("%15s %d", name, &minutes);
            Target *target = make_target(name, minutes);
            if (target == NULL) {
                printf("メモリを確保できません\n");
                free_targets(head);
                return 1;
            }
            target->next = head;
            head = target;
        } else if (operation == 2) {
            scanf("%d %15s", &number, name);
            telescopes[number - 1].target = find_target(head, name);
        } else if (operation == 3) {
            scanf("%d", &number);
            Target *target = telescopes[number - 1].target;
            if (target == NULL) {
                printf("望遠鏡 %d は待機中です\n", number);
            } else {
                printf("観測終了: %s (%d 分)\n", target->name, target->minutes);
                release_telescopes(telescopes, 3, target);
                head = remove_target(head, target);
            }
        } else if (operation == 4) {
            scanf("%15s", name);
            Target *target = find_target(head, name);
            release_telescopes(telescopes, 3, target);
            head = remove_target(head, target);
        } else {
            print_telescopes(telescopes, 3);
        }
    }
    free_targets(head);
    return 0;
}

// 天体のノードを 1 つ作って返す。領域を確保できなければ NULL を返す
Target *make_target(const char *name, int minutes) {
    Target *target = malloc(sizeof(Target));
    if (target == NULL) {
        return NULL;
    }
    strcpy(target->name, name);
    target->minutes = minutes;
    target->next = NULL;
    return target;
}

// 名前が name の天体を探して返す。無ければ NULL を返す
Target *find_target(Target *head, const char *name) {
    Target *p = head;
    while (p != NULL && strcmp(p->name, name) != 0) {
        p = p->next;
    }
    return p;
}

// target を一覧から抜いて、解放する。抜いた後の先頭の天体を返す
Target *remove_target(Target *head, Target *target) {
    if (head == target) {
        head = target->next;
    } else {
        Target *prev = head; // target の 1 つ前の天体を探す
        while (prev->next != target) {
            prev = prev->next;
        }
        prev->next = target->next;
    }
    free(target);
    return head;
}

// target に向けている望遠鏡を、すべて待機中にする
void release_telescopes(Telescope *telescopes, int count, const Target *target) {
    for (int i = 0; i < count; i++) {
        if (telescopes[i].target == target) {
            telescopes[i].target = NULL;
        }
    }
}

// 望遠鏡ごとに、向けている天体を 1 行ずつ出力する
void print_telescopes(const Telescope *telescopes, int count) {
    for (int i = 0; i < count; i++) {
        const Target *target = telescopes[i].target;
        if (target == NULL) {
            printf("望遠鏡 %d: 待機中\n", i + 1);
        } else {
            printf("望遠鏡 %d: %s (%d 分)\n", i + 1, target->name, target->minutes);
        }
    }
}

// すべての天体の領域を解放する
void free_targets(Target *head) {
    while (head != NULL) {
        Target *next = head->next;
        free(head);
        head = next;
    }
}
