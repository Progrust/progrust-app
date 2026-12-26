// TODO: 出力は変えずに、どんな入力でも、確保した領域が、プログラムが終わるまでに
//       すべて解放されるようにする
// TODO: 出力は、次の形のままにする（名前と時間は、入力によって変わる）
// curry は登録済みです
// soup は見つかりません
// curry: 45 分 #####
// レシピはありません
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// レシピ 1 つ分のノード
typedef struct Recipe {
    char *name;          // レシピの名前（ヒープの領域）
    int *minutes;        // 手順ごとの時間。単位は分（ヒープの領域）
    int count;           // 手順の数
    struct Recipe *next; // 次のレシピ
} Recipe;

Recipe *read_recipe(void);
Recipe *find_recipe(Recipe *head, const char *name);
Recipe *add_recipe(Recipe *head, Recipe *recipe);
void rewrite_recipe(Recipe *head, Recipe *input);
Recipe *remove_recipe(Recipe *head, const char *name);
char *make_bar(int minutes);
void print_recipes(const Recipe *head);
void free_recipes(Recipe *head);

int main(void) {
    Recipe *head = NULL; // レシピの一覧。1 つも無ければ NULL
    int operation = 0;   // 操作の番号
    while (scanf("%d", &operation) == 1) {
        if (operation == 0) {
            return 0;
        } else if (operation == 1 || operation == 2) {
            Recipe *recipe = read_recipe();
            if (recipe == NULL) {
                printf("メモリを確保できません\n");
                free_recipes(head);
                return 1;
            }
            if (operation == 1) {
                head = add_recipe(head, recipe);
            } else {
                rewrite_recipe(head, recipe);
            }
        } else if (operation == 3) {
            char name[16] = "";
            scanf("%15s", name);
            head = remove_recipe(head, name);
        } else {
            print_recipes(head);
        }
    }
    free_recipes(head);
    return 0;
}

// 入力からレシピを 1 つ読み、ノードを作って返す。領域を確保できなければ NULL を返す
Recipe *read_recipe(void) {
    char name[16] = "";
    int count = 0;
    scanf("%15s %d", name, &count);
    Recipe *recipe = malloc(sizeof(Recipe));
    if (recipe == NULL) {
        return NULL;
    }
    recipe->name = malloc(strlen(name) + 1);
    recipe->minutes = malloc(count * sizeof(int));
    if (recipe->name == NULL || recipe->minutes == NULL) {
        free(recipe->name);
        free(recipe->minutes);
        free(recipe);
        return NULL;
    }
    strcpy(recipe->name, name);
    for (int i = 0; i < count; i++) {
        scanf("%d", &recipe->minutes[i]);
    }
    recipe->count = count;
    recipe->next = NULL;
    return recipe;
}

// 名前が name のレシピを探して返す。無ければ NULL を返す
Recipe *find_recipe(Recipe *head, const char *name) {
    Recipe *p = head;
    while (p != NULL && strcmp(p->name, name) != 0) {
        p = p->next;
    }
    return p;
}

// recipe を一覧の先頭に加えて、新しい先頭を返す。同じ名前のレシピがあれば、加えない
Recipe *add_recipe(Recipe *head, Recipe *recipe) {
    if (find_recipe(head, recipe->name) != NULL) {
        printf("%s は登録済みです\n", recipe->name);
        return head;
    }
    recipe->next = head;
    return recipe;
}

// 一覧の中の、input と同じ名前のレシピの手順を、input の手順に替える
void rewrite_recipe(Recipe *head, Recipe *input) {
    Recipe *recipe = find_recipe(head, input->name);
    if (recipe == NULL) {
        printf("%s は見つかりません\n", input->name);
        return;
    }
    recipe->minutes = input->minutes;
    recipe->count = input->count;
}

// 名前が name のレシピを一覧から取り除いて、取り除いた後の先頭を返す
Recipe *remove_recipe(Recipe *head, const char *name) {
    Recipe *recipe = find_recipe(head, name);
    if (recipe == NULL) {
        printf("%s は見つかりません\n", name);
        return head;
    }
    if (recipe == head) {
        head = recipe->next;
    } else {
        Recipe *prev = head; // recipe の 1 つ前のレシピを探す
        while (prev->next != recipe) {
            prev = prev->next;
        }
        prev->next = recipe->next;
    }
    free(recipe);
    return head;
}

// 時間の長さを表す文字列を、ヒープに作って返す。10 分ごとに # を 1 つ並べ、10 分に
// 満たない残りがあれば、もう 1 つ並べる。領域を確保できなければ NULL を返す
char *make_bar(int minutes) {
    int length = (minutes + 9) / 10;
    char *bar = malloc(length + 1);
    if (bar == NULL) {
        return NULL;
    }
    for (int i = 0; i < length; i++) {
        bar[i] = '#';
    }
    bar[length] = '\0';
    return bar;
}

// 新しく登録したレシピから順に、時間の合計を 1 行ずつ出力する
void print_recipes(const Recipe *head) {
    if (head == NULL) {
        printf("レシピはありません\n");
    }
    for (const Recipe *p = head; p != NULL; p = p->next) {
        int total = 0;
        for (int i = 0; i < p->count; i++) {
            total += p->minutes[i];
        }
        printf("%s: %d 分 %s\n", p->name, total, make_bar(total));
    }
}

// すべてのレシピの領域を解放する
void free_recipes(Recipe *head) {
    while (head != NULL) {
        Recipe *next = head->next;
        free(head->name);
        free(head->minutes);
        free(head);
        head = next;
    }
}
