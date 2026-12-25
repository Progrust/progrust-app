## 考え方

天体のノードを解放しても、そのアドレスを持っているポインタは変わりません。そこで、ノードを解放する前に、そのノードのアドレスを持っているポインタを、すべて挙げます。

- 一覧の `head` と、前のノードの `next` は、`remove_target` がつなぎ替えます。
- `telescopes[i].target` は、`remove_target` からは見えません。その天体に向けた望遠鏡が何台あるかは、入力で変わります。

そのため、解放する前に 3 台すべてを調べて、その天体を指していれば `NULL` を入れます。初期コードを「例」の入力で「実行」すると、ある 1 回では、`観測終了: P (0 分)` と、向けていないはずの `望遠鏡 2: spica (30 分)` が出力されました。

誤りは 4 つです。

| 場所 | 誤り | 直し方 |
| --- | --- | --- |
| 操作 3 の出力 | 解放した天体の名前と時間を読む | 解放する前に出力する |
| 操作 3 の望遠鏡 | 命じられた 1 台にだけ `NULL` を入れるので、同じ天体を指すほかの望遠鏡が残る | 指している望遠鏡のすべてに `NULL` を入れる |
| 操作 3 の始め | 待機中かどうかを確かめない | `NULL` なら、待機中と出力して何もしない |
| 操作 4 | どの望遠鏡にも `NULL` を入れない。`remove_target` の `target = NULL;` は、望遠鏡には届かない | 解放する前に、指している望遠鏡に `NULL` を入れる |

## 模範解答

```c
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
```

## ポイント

- **無効になるのは、指しているすべてのポインタ**: `free(target)` で使えなくなるのは、変数 `target` だけではありません。同じノードを指す `telescopes[i].target` も、解放した領域を指すダングリングポインタになります。
- **順番**: 出力を済ませ、指している望遠鏡に `NULL` を入れてから、最後に解放します。解放した後に `telescopes[i].target == target` と比べて `NULL` を入れても、「提出」では正解になります。しかし、C の規格では、解放した領域を指すポインタの値は決まっていません。比べることも、解放の前に済ませます。
- **引数に入れた `NULL` は届かない**: 引数は値のコピーです。`remove_target` の中の `target = NULL;` で変わるのは、そのコピーだけで、`main` の変数にも、望遠鏡にも届きません。
- **`NULL` を「待機中」の印にする**: 解放した天体を指さないように入れた `NULL` は、「どの天体にも向けていない」という印にもなります。`NULL` のポインタを使って `target->name` などを読むのは、未定義動作です。そのため、使う前に `NULL` かどうかを確かめます。
- **検査の報告の読み方**: 最初の `#0` の行が使った場所で、`freed by thread T0 here:` の後が、解放した場所と、その呼び出し元です。直すのは、使った場所とは限りません。たとえば下の 1 つ目の間違いでは、使った場所は `print_telescopes` の `printf`（main.c:121）ですが、直すのは、解放の前に `NULL` を入れる行（main.c:53）です。

## よくある間違い

次の例は、模範解答の一部を、挙げたとおりに変えて動かした場合です。行番号は、変えた後のコードのものです。どれも、ビルドの警告は出ません。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### 操作 3 で、命じられた望遠鏡にだけ `NULL` を入れる

操作 3 の `release_telescopes(telescopes, 3, target);` を、`telescopes[number - 1].target = NULL;` にした場合です。「基本の例」の入力の「実行」では、`望遠鏡 2: spica (30 分)` が出力されました。望遠鏡 2 は、`spica` に向けていません。解放した `vega` の領域が、次に確保した `spica` に使い回されたからです。「提出」では「解放後の使用（main.c:121）」が報告されます。

### 解放した後に、手元の `target` にだけ `NULL` を入れる

操作 4 の `release_telescopes` の呼び出しを消し、`remove_target` の後に `target = NULL;` を書いた場合です。「観測を取りやめる」の入力の「実行」では、取りやめた直後の望遠鏡 1 が `望遠鏡 1:  (0 分)` になり、`altair` を加えた後は、望遠鏡 1 と 3 が `altair (15 分)` になりました。「提出」では「解放後の使用（main.c:121）」が報告されます。

### 解放した後に出力する

操作 3 の `観測終了` の出力を、`remove_target` の後に移した場合です。「基本の例」の入力の「実行」では、`観測終了: P (0 分)` が出力されました。「提出」では「解放後の使用（main.c:54）」が報告されます。

### 待機中かどうかを確かめない

操作 3 の `if` と `else` の分岐をなくし、出力と解放をいつも行うようにした場合です。「待機中の望遠鏡で観測を終える」の入力の「実行」は、「シグナル SIGSEGV で終了しました」になりました。「提出」では「NULL や無効なアドレスへのアクセス（main.c:49）」が報告されます。

### `NULL` を入れる代わりに、一覧にあるかを探す

`release_telescopes` をなくし、望遠鏡のポインタを使うたびに、同じアドレスの天体が一覧にあるかを探す場合です。次の関数を足し、操作 3 と `print_telescopes` で、`telescopes[...].target` の代わりに、この関数の戻り値を使います（`print_telescopes` には、引数で `head` も渡します）。

```c
// 一覧の中から、target と同じアドレスの天体を探して返す。無ければ NULL を返す
Target *find_listed(Target *head, const Target *target) {
    Target *p = head;
    while (p != NULL && p != target) {
        p = p->next;
    }
    return p;
}
```

「同じ名前の天体を加え直す」の入力の「実行」では、始めの出力で、待機中のはずの望遠鏡 1 と 2 が `vega (90 分)` になりました。新しい `vega` が前の `vega` の領域に確保されて、前の天体と区別できなくなったからです。

しかし、「提出」では、テストケースがすべて通ります。メモリの検査は、解放した領域をしばらく取っておき、すぐには使い回さないからです。正解になっても、この書き方は誤りです。解放した領域を指すポインタは、値で調べるのではなく、解放する前に `NULL` を入れます。

## 別の書き方

次の書き方も正解です。

- 望遠鏡を調べる繰り返しを、操作 3 と操作 4 のそれぞれに書く。
- `remove_target` に望遠鏡の配列も渡して、`NULL` を入れることと解放することを、1 つの関数にまとめる。
- 出力する名前と時間を、解放する前に、ほかの変数に写しておく。
