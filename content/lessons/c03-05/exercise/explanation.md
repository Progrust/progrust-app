## 考え方

このプログラムの出力は、初めから正しいので、「実行」では誤りが分かりません。「提出」で分かるのも、残った領域の件数とバイト数だけです。そこで、`malloc` の 1 つ 1 つについて、次の 2 つを追います。

1. その領域を、どのポインタが指しているか。
2. その領域は、どこで要らなくなるか。

要らなくなった領域は、指すポインタが無くなる前に `free` に渡します。

初期コードを「例」の入力で「提出」すると、「メモリリーク」になり、「解放されていない領域が 11 件あります（合計 118 バイト）。」と報告されます。解放が足りないところは 6 つです。

| 場所 | 起きていること | 直し方 |
| --- | --- | --- |
| `main` の操作 0 | `return 0;` で戻るので、最後の `free_recipes` を通らず、一覧がまるごと残る | `break` で繰り返しを抜けて、`free_recipes` を通る |
| `add_recipe` の、登録済みのとき | 読み込んだレシピを、一覧に加えないまま戻る | 読み込んだレシピをまるごと解放する |
| `rewrite_recipe` の、見つからないとき | 読み込んだレシピを残して戻る | 読み込んだレシピをまるごと解放する |
| `rewrite_recipe` の、見つかったとき | `recipe->minutes` を上書きして、前の手順の領域を失う。読み込んだ名前とノードも残る | 上書きする前に前の手順の領域を解放し、読み込んだ名前とノードも解放する |
| `remove_recipe` | ノードだけを解放して、名前と手順の領域が残る | 3 つの領域をすべて解放する |
| `print_recipes` | `make_bar` の戻り値を `printf` にそのまま渡すので、文字列の領域を指すものが無い | 戻り値を変数で受け取り、出力した後で解放する |

模範解答では、レシピ 1 つ分の 3 つの領域を解放する処理を `free_recipe` にまとめて、5 か所で使っています。

## 模範解答

```c
// レシピの一覧を管理する。確保した領域は、使わなくなったところで解放する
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
void free_recipe(Recipe *recipe);
void free_recipes(Recipe *head);

int main(void) {
    Recipe *head = NULL; // レシピの一覧。1 つも無ければ NULL
    int operation = 0;   // 操作の番号
    while (scanf("%d", &operation) == 1) {
        if (operation == 0) {
            break; // 繰り返しの後の free_recipes で、残りのレシピを解放する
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
        free_recipe(recipe);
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

// recipe を一覧の先頭に加えて、新しい先頭を返す。同じ名前のレシピがあれば、加えずに
// recipe を解放する
Recipe *add_recipe(Recipe *head, Recipe *recipe) {
    if (find_recipe(head, recipe->name) != NULL) {
        printf("%s は登録済みです\n", recipe->name);
        free_recipe(recipe);
        return head;
    }
    recipe->next = head;
    return recipe;
}

// 一覧の中の、input と同じ名前のレシピの手順を、input の手順に替える。使わなかった
// 領域は解放する
void rewrite_recipe(Recipe *head, Recipe *input) {
    Recipe *recipe = find_recipe(head, input->name);
    if (recipe == NULL) {
        printf("%s は見つかりません\n", input->name);
        free_recipe(input);
        return;
    }
    free(recipe->minutes); // 上書きする前に、前の手順の領域を解放する
    recipe->minutes = input->minutes;
    recipe->count = input->count;
    free(input->name); // input->minutes の領域は、一覧のレシピが使うので解放しない
    free(input);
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
    free_recipe(recipe);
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
        char *bar = make_bar(total);
        if (bar == NULL) {
            printf("%s: %d 分\n", p->name, total);
        } else {
            printf("%s: %d 分 %s\n", p->name, total, bar);
        }
        free(bar);
    }
}

// レシピ 1 つ分の領域（名前、手順の時間、ノード）を解放する
void free_recipe(Recipe *recipe) {
    free(recipe->name);
    free(recipe->minutes);
    free(recipe);
}

// すべてのレシピの領域を解放する
void free_recipes(Recipe *head) {
    while (head != NULL) {
        Recipe *next = head->next;
        free_recipe(head);
        head = next;
    }
}
```

## ポイント

- **解放を忘れる形は 1 つではない**: `remove_recipe` は、解放の書き忘れです。`rewrite_recipe` の `recipe->minutes = input->minutes;` は、ポインタを上書きして、前の領域への手がかりを失う形です。`make_bar(total)` の戻り値を `printf` にそのまま渡す形は、戻り値を受け取るポインタが無いので、初めから解放できません。
- **早く戻る経路でも解放する**: 登録済みの名前、見つからない名前、操作 0 は、いつもの処理の途中で戻ります。そこまでに確保した領域があるかを、戻る場所ごとに確かめます。
- **まるごと解放してよいかを確かめる**: `rewrite_recipe` で読み込んだレシピのうち、名前とノードは要らなくなりますが、手順の領域は、一覧のレシピが使い続けます。
- **件数とバイト数を手がかりにする**: メモリリークの報告には、行番号が出ません。このプログラムで確保する領域の大きさは、次のとおりです。
  - ノード: `sizeof(Recipe)`。この環境では 32 バイトです（メンバーの間の空きを含みます）。
  - 名前: 文字数 + 1 バイト。
  - 手順の時間: 4 × 手順の数バイト。
  - `#` の文字列: `#` の数 + 1 バイト。

  初期コードの「例」の入力で報告される 11 件・118 バイトは、次のように分けられます。

  | 漏れる場所 | 残る領域 | 件数 | バイト数 |
  | --- | --- | --- | --- |
  | `print_recipes` | `##`、`####`、`#####` の文字列 | 3 | 3 + 5 + 6 = 14 |
  | `rewrite_recipe`（`curry` の書き直し） | 前の手順、読み込んだ名前、読み込んだノード | 3 | 12 + 6 + 32 = 50 |
  | `add_recipe`（`soup` が登録済み） | 読み込んだノード、名前、手順 | 3 | 32 + 5 + 4 = 41 |
  | `remove_recipe`（`soup` を取り除く） | 名前、手順 | 2 | 5 + 8 = 13 |

- **テストケースごとに通る経路が違う**: 検査で見つかるのは、実行した経路のリークだけです。たとえば「レシピが無い」は、初期コードのままでも通ります。1 つのケースが通っても、ほかの経路のリークは残っていることがあります。

## よくある間違い

次の例は、模範解答の一部を、挙げたとおりに変えて、「例」の入力で動かした場合です。行番号は、変えた後のコードのものです。どれも、ビルドの警告は出ません。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### 書き直しの後、読み込んだレシピをまるごと解放する

`rewrite_recipe` の最後の `free(input->name);` と `free(input);` の 2 行を、`free_recipe(input);` にした場合です。「実行」では、最後の行が `curry: 0 分 ` になり、「シグナル SIGABRT で終了しました」になりました。「提出」では「解放後の使用（main.c:157）」が報告されます。`recipe->minutes` と `input->minutes` は同じ領域を指しているので、一覧のレシピが使う手順まで解放しています。

### 上書きした後で、手順の領域を解放する

`free(recipe->minutes);` を、`recipe->minutes = input->minutes;` の後に移した場合です。「実行」では、上と同じように、最後の行が `curry: 0 分 ` になり、SIGABRT で終わりました。「提出」では「解放後の使用（main.c:158）」が報告されます。上書きした後の `recipe->minutes` が指すのは、新しい手順の領域です。前の手順の領域は指すものが無くなって残り、新しい手順の領域が解放されます。

### ノードを先に解放する

`free_recipe` で、`free(recipe);` を先に書き、その後で `recipe->name` と `recipe->minutes` を解放した場合です。「実行」では、`soup は登録済みです` の後、SIGABRT で終わりました。「提出」では「解放後の使用（main.c:173）」が報告されます。名前と手順の領域のアドレスは、ノードの中にあります。ノードを解放した後は、そのメンバーを読めません。

### `free(make_bar(total));` を足す

`print_recipes` で、`bar` の変数を使わず、初期コードの `printf` の行の後に `free(make_bar(total));` を足した場合です。出力は正しいままですが、「提出」では「メモリリーク」になり、3 件・14 バイトが残ります。`make_bar` は、呼び出すたびに新しい領域を確保します。`free` に渡したのは 2 回目の呼び出しで作った別の文字列で、`printf` に渡した文字列は残っています。

## 別の書き方

次の書き方も正解です。

- 操作 0 は `break` にせず、`return 0;` の前に `free_recipes(head);` を書く。
- `rewrite_recipe` で、`minutes` のポインタを入れ替えて、前の手順の領域を `input` に持たせてから、`free_recipe(input);` でまるごと解放する。
- `add_recipe` や `rewrite_recipe` の中ではなく、呼び出し元の `main` で、読み込んだレシピを解放する（関数の戻り値などを変える）。
