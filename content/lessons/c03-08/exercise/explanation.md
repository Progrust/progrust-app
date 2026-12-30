## 考え方

関数を呼び出すところを 1 つずつ見て、「呼び出した後、この荷物は誰が所有しているか」を、宣言の前のコメントから答えます。答えが `main` なら、解放するか、ほかの場所に所有を渡さなければなりません。関数の中身も、コメントの取り決めのとおりになっているかを確かめます。

誤りは、次の 6 つです。

| 誤り | 起きること | 直し方 |
| --- | --- | --- |
| 操作 `1` で、箱に入らなかった荷物を解放していない | メモリリーク | `free_parcel` で解放する |
| 操作 `2` で、受け取った荷物を `free` で解放している | 宛名の領域がメモリリークになる | `free_parcel` で解放する |
| 操作 `3` で、移せなかった荷物を、元の箱に戻していない | `take_parcel` を直すと、荷物が消え、メモリリークになる | `put_parcel` で元の箱に戻す |
| 操作 `4` で、借りただけの荷物を解放している | 解放後の使用や二重解放になる | 解放しない |
| `take_parcel` が、箱を空にしていない | 移した荷物が 2 つの箱に出る。解放後の使用や二重解放になる | 取り出した箱に `NULL` を入れる |
| `free_locker` が、荷物を `free` で解放している | 宛名の領域がメモリリークになる | `free_parcel` で解放する |

3 つ目の誤りは、はじめは表に出ません。`take_parcel` が箱を空にしないので、移せなかった荷物が、元の箱に残ったままになるからです。`take_parcel` を直すと、この誤りが表に出ます。

初期コードを「基本の例」の入力で「実行」すると、移したはずの `sato 8 kg` が 1 番と 4 番の両方の箱に出て、最後にシグナル SIGABRT で終了します。この結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

「提出」すると、「解放後の使用（main.c:150）」と報告されます。150 行目は、`find_heaviest` が荷物の重さを比べる行です。報告の続きには、その領域を解放した場所として、`main` の `free(parcel);`（main.c:83）が出ます。操作 `2 2` で荷物を解放した後も 2 番の箱にアドレスが残っていて、操作 `4` がその領域を読むからです。報告される行と、直すところは、同じとは限りません。

「実行」の出力が正しくても、誤りが残っていることがあります。テストケースの「使用中の箱に入れる」の入力では、初期コードの出力は正しくなりますが、「提出」では「メモリリーク」になります。

## 模範解答

```c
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
```

## ポイント

- **結果によって、所有者が変わる関数がある**: `put_parcel` が `true` を返したら、荷物はロッカーが所有します。`false` を返したら、呼び出し元が所有したままです。`false` のとき、操作 `1` では荷物を解放し、操作 `3` では元の箱に戻します。同じ関数でも、そのあと荷物をどうするかは、呼び出すところごとに考えます。
- **所有を渡したら、手元に残ったアドレスを消す**: `take_parcel` は、荷物の所有を呼び出し元に渡します。箱にアドレスが残っていると、ロッカーも所有しているように見えて、同じ荷物を 2 回解放することになります。そこで、箱に `NULL` を入れます。
- **借りた側は、解放しない**: `find_heaviest` は、荷物を貸すだけです。戻り値の型は `take_parcel` と同じ `Parcel *` で、違いは、コメントに書いた取り決めにしかありません。取り決めに合わないコードを書いても、コンパイラは何も言いません。
- **作る関数と壊す関数を対にする**: 荷物は `new_parcel` で作り、`free_parcel` で解放します。荷物が 2 つの領域を使うことは、この 2 つの関数の中にまとまっています。荷物を解放するところでは、いつも `free_parcel` を使います。

## よくある間違い

次の例は、模範解答を一部だけ変えて、「基本の例」の入力で動かした場合です。行番号は、そのように変えたコードのもので、書き方によって変わります。どれも、ビルドの警告は出ません。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### 移せなかった荷物を、元の箱に戻さない

操作 `3` で、`put_parcel(&locker, n, parcel);` を書かなかった場合です。「実行」すると、`2 番は使用中です` の次に `1 番は空です` が出ます。宛名が `sato` の荷物は、どの箱にも無くなっていて、最後の出力は `荷物はありません` になります。出力が違うので、「提出」は不正解です。この荷物の領域は解放されないままですが、出力が違うときは、メモリリークの検査まで進みません。

### 移せなかった荷物を解放する

元の箱に戻す代わりに、次のように解放した場合です。

```c
} else if (!put_parcel(&locker, to, parcel)) {
    printf("%d 番は使用中です\n", to);
    free_parcel(parcel);
}
```

出力は、上の例と同じです。メモリの誤りは 1 つもありません。しかし、解放のしかたが正しくても、荷物が消えるので不正解です。取り決めでは、移せなかった荷物は `main` が所有したままで、問題文では、`n` 番の箱に残ることになっています。

### `put_parcel` の中で解放する

`put_parcel` が `false` を返す前に荷物を解放して、操作 `1` の `free_parcel` を消した場合です。

```c
if (locker->boxes[n - 1] != NULL) {
    free_parcel(parcel);
    return false;
}
```

操作 `3` では、解放した荷物を、元の箱に戻すことになります。「基本の例」の入力で「実行」すると、操作 `5` の出力が 3 番の箱まで出たところで、シグナル SIGSEGV で終了します。「提出」では「解放後の使用（main.c:149）」が報告されます。149 行目は `print_parcel` の `printf` で、その領域を解放したのは、`put_parcel` から呼び出された `free_parcel` です。`false` のときは呼び出し元が所有したままになる、という取り決めを、関数の側が破っています。

### `free_locker` が `free` のまま

`free_locker` の荷物の解放を、`free(locker->boxes[i]);` のままにした場合です。「実行」の出力は正しくなります。しかし「提出」では「メモリリーク」になり、`解放されていない領域が 1 件あります（合計 5 バイト）。` と報告されます。残っているのは、宛名の `sato` と `'\0'` の 5 バイトです。

### いちばん重い荷物を解放する

操作 `4` で、出力した後に `free_parcel(parcel);` を呼び出した場合です。「実行」の出力は正しく見えますが、シグナル SIGABRT で終了します。「提出」では「解放後の使用（main.c:117）」が報告されます。117 行目は `free_parcel` の中で、`free_locker` が、解放済みの荷物をもう一度解放しようとしたところです。

## 別の書き方

次の書き方も正解です。

- 操作 `3` で、取り出す前に、移す先の箱が使用中かどうかを調べる。荷物を取り出すのは、移せると分かってからになります。空の箱かどうかは、先に調べます。

```c
if (locker.boxes[n - 1] == NULL) {
    printf("%d 番は空です\n", n);
} else if (locker.boxes[to - 1] != NULL) {
    printf("%d 番は使用中です\n", to);
} else {
    put_parcel(&locker, to, take_parcel(&locker, n));
}
```

- `free_locker` で、`take_parcel` で取り出してから、`free_parcel` に渡す。取り出した箱は空になるので、`NULL` を入れる行は要りません。`free_parcel` は、`NULL` を受け取ると、その指す先を読もうとするので、空の箱は先に除きます。

```c
void free_locker(Locker *locker) {
    for (int i = 0; i < 5; i++) {
        Parcel *parcel = take_parcel(locker, i + 1);
        if (parcel != NULL) {
            free_parcel(parcel);
        }
    }
}
```
