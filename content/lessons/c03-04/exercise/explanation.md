## 考え方

`free` に渡してよいのは、`malloc` などが返した先頭のアドレスと `NULL` だけです。`NULL` でないアドレスは、領域 1 つにつき 1 回だけ渡します。

このプログラムでは、1 つの題名の領域を、何個もの枠が指します。そこで、題名を変えるときや番組を取りやめるときは、次の順にします。

1. 指定された枠の、前の題名のアドレスを `old` に取っておく。
2. `old` を指している枠を、すべて新しい題名（取りやめるなら `NULL`）に替える。
3. `old` を、1 回だけ解放する。

模範解答では、この処理を `replace_program` にまとめ、題名を決めるとき、番組を取りやめるとき、最後に解放するときの 3 か所で使っています。

初期コードを「例」の入力で「実行」すると、ある 1 回では、何も出力されずに「シグナル SIGABRT で終了しました」になりました。「提出」では「確保していない領域の解放（main.c:79）」が報告されます。

誤りは 5 つです。

| 場所 | 誤り | 直し方 |
| --- | --- | --- |
| 操作 1 の `char *title = "未定";` | 文字列リテラルのアドレスを枠に入れるので、後で `malloc` していない領域を解放する。別々の未定の番組が、同じアドレスにもなる | `copy_text` で複製する |
| `decide_title` の `title++` | 複製した領域の途中のアドレスを枠に入れるので、後で先頭でないアドレスを解放する | 複製する前に、`word` のほうを進める |
| `decide_title` の `free` と代入 | 指定した枠しか替えないので、同じ番組のほかの枠が、解放した領域を指したまま残る | 同じ番組の枠を、すべて替える |
| `remove_program` | 指定した枠しか空けない | 同じ番組の枠を、すべて空ける |
| `free_slots` | 枠ごとに解放するので、番組が 2 つ以上の枠を使っていると、同じ領域を何回も解放する | 同じ番組の枠をすべて空けてから、1 回だけ解放する |

## 模範解答

```c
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
```

## ポイント

- **領域の数だけ解放する**: 1 つの番組が枠を 2 つ使っていても、題名の領域は 1 つです。`free` は、枠の数ではなく、領域の数だけ呼びます。
- **ほかの枠を先に替える**: 1 つの枠に `NULL` を入れても、同じ領域を指すほかの枠は変わりません。同じ領域を指す枠をすべて替えてから解放すれば、次にその番組の枠を見たときに、もう一度解放することがありません。解放した後にアドレスを比べて枠を替えても「提出」では正解になりますが、C の規格では、解放した領域を指すポインタの値は決まっていません。比べることは、解放の前に済ませます。
- **`free(NULL)` は何もしない**: 空いている枠の `title` は `NULL` です。`free` に渡しても何も起きないので、取りやめるときも、最後に解放するときも、空いている枠を特別に扱わなくて済みます。
- **`free` に渡せるアドレスにそろえる**: どの枠の `title` も、「`malloc` が返した先頭のアドレスか `NULL`」にそろえておくと、解放する場所ごとに、`free` に渡してよいアドレスかどうかを気にしなくて済みます。文字列リテラルのアドレスと、領域の途中のアドレスは、これに合いません。ただし、同じ領域を 1 回だけ解放することは、これとは別に守る必要があります。
- **同じ番組かどうかは、アドレスで見分ける**: 題名の文字が同じでも、別の操作 1 で入れた番組は、領域が別です。
- **二重解放の報告の読み方**: 最初に出てくる `main.c` の行が 2 回目の解放の場所で、`freed by thread T0 here:` の後に出てくる `main.c` の行が 1 回目の解放の場所です。最後の解放の繰り返しで起きると、下の 1 つ目の間違いのように、どちらも同じ行になります。

## よくある間違い

次の例は、模範解答の一部を、挙げたとおりに変えて動かした場合です。行番号は、変えた後のコードのものです。どれも、ビルドの警告は出ません。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### 最後の解放で、枠ごとに解放する

`free_slots` の中の `replace_program(slots, count, i, NULL, false);` を、`free(slots[i].title);` と `slots[i].title = NULL;` の 2 行にした場合です。「基本の例」の入力の「実行」では、番組表は 2 回とも正しく出力されますが、「シグナル SIGABRT で終了しました」になりました。「提出」では「二重解放（main.c:109）」が報告されます。`NULL` が入るのは、解放した枠だけです。次の枠は同じアドレスを持ったままなので、同じ領域をもう一度解放します。

### 取りやめるときに、指定された枠だけを空ける

操作 3 の `replace_program` の呼び出しを、`free(slots[number - 1].title);` と `slots[number - 1].title = NULL;` の 2 行にした場合です。「番組の途中の枠を指定する」の入力の「実行」では、取りやめた後の枠 2 と 3 が `2: `、`3: ` のように空の題名になり、枠 3 に `quiz` を入れると、枠 2 まで `2: quiz` になりました。「提出」では「解放後の使用（main.c:102）」が報告されます。

### `*` を、複製した後で飛ばす

`decide_title` で、先に `word` を複製してから、`title[0]` が `*` なら `title++` にした場合です。「基本の例」の入力の「実行」では、番組表は正しく出力されますが、「シグナル SIGABRT で終了しました」になりました。「提出」では「確保していない領域の解放（main.c:75）」が報告されます。報告には `1 bytes inside of 14-byte region` と出ます。これは、14 バイトの領域の先頭から 1 バイト進んだアドレスを渡した、という意味です。

### 「未定」の文字列リテラルを使い、解放しない

操作 1 は文字列リテラル `"未定"` のアドレスを入れたままにして、`replace_program` の `free(old);` を、`old` が `NULL` でなく、題名が「未定」でもないときだけ呼ぶようにした場合です。メモリの誤りは報告されませんが、「未定の番組が並ぶ」の入力では、`2 4 weather` の後に 6 つの枠がすべて `weather` になり、不正解です。どの未定の番組も同じアドレスを指すので、区別できないからです。

### 同じ番組かどうかを、題名の文字で決める

`replace_program` で、アドレスを比べる代わりに `strcmp` で題名を比べた場合です（`old` が `NULL` のときは何もせず、空いている枠は比べないようにします）。「同じ題名の番組が並ぶ」の入力では、`2 2 *music` の後に枠 3 と 4 も生放送になり、`3 4` の後は 6 つとも空いて、不正解です。題名を替えられた別の番組の領域は、どの枠からも指されなくなるので、解放もできません。

## 別の書き方

次の書き方も正解です。

- 同じ番組の枠を探す繰り返しを、題名を決めるとき、取りやめるとき、最後の解放のそれぞれに書く。
- 番組の枠は続いているので、最後の解放では、次の枠と同じアドレスなら解放せず、番組の最後の枠でだけ解放する。
- 題名は 15 文字以下なので、番組ごとに 16 バイトの領域を 1 つ確保して、題名を変えるときは、中身だけを `strcpy` で上書きする。生放送かどうかは、その番組の枠のすべてで変える。取りやめるときと最後の解放で、領域 1 つにつき 1 回だけ解放することは同じです。
