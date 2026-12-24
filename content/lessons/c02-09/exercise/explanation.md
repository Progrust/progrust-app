## 考え方

1. **入れる場所を探す**: 先頭から、加える予約より時刻が早い予約が続くあいだ、たどります。つなぎ直すには、1 つ前の予約も要るので、`prev` で覚えておきます。
2. **つないでから、前を書き換える**: 新しいノードの `next` を先につなぎ、それから、1 つ前の `next` を新しいノードにします。先頭に入れるときは、新しいノードが先頭になります。
3. **同じ名前を、最後まで探す**: 予約は、いくつもあることがあります。1 件取り除いた後も、最後までたどります。
4. **解放する前に、次を覚える**: 解放した領域の `next` は読めないので、先に別の変数に入れます。
5. **最後の 1 件まで扱う**: 件数を数えるときと出力するときは、`p` が `NULL` になるまでたどります。
6. **名前とノードの両方を解放する**: 1 件の予約は、ヒープの領域を 2 つ持っています。

## 模範解答

```c
// テニスコートの予約を、時刻の早い順に並べた連結リストで管理する
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 予約 1 件分のノード
typedef struct Booking {
    int hour;             // 始まる時刻（時）
    char *name;           // 予約した人の名前（ヒープの領域）
    struct Booking *next; // 次の予約
} Booking;

Booking *make_booking(int hour, const char *name);
Booking *insert_booking(Booking *head, Booking *booking);
Booking *cancel_bookings(Booking *head, const char *name);
int count_bookings(const Booking *head);
void print_bookings(const Booking *head);
void free_bookings(Booking *head);

int main(void) {
    Booking *head = NULL; // 先頭の予約。1 件も無ければ NULL
    int operation = 0;    // 操作の番号
    while (scanf("%d", &operation) == 1) {
        int hour = 0;
        char name[21] = "";
        if (operation == 1) {
            scanf("%d %20s", &hour, name);
            Booking *booking = make_booking(hour, name);
            if (booking == NULL) {
                printf("メモリを確保できません\n");
                free_bookings(head);
                return 1;
            }
            head = insert_booking(head, booking);
        } else {
            scanf("%20s", name);
            head = cancel_bookings(head, name);
        }
        print_bookings(head);
    }
    free_bookings(head);
    return 0;
}

// 予約のノードを 1 つ作って返す。領域を確保できなければ NULL を返す
Booking *make_booking(int hour, const char *name) {
    Booking *booking = malloc(sizeof(Booking));
    if (booking == NULL) {
        return NULL;
    }
    booking->name = malloc(strlen(name) + 1);
    if (booking->name == NULL) {
        free(booking);
        return NULL;
    }
    strcpy(booking->name, name);
    booking->hour = hour;
    booking->next = NULL;
    return booking;
}

// 予約を、時刻の早い順になるようにつなぐ。つないだ後の先頭の予約を返す
Booking *insert_booking(Booking *head, Booking *booking) {
    Booking *prev = NULL; // p の 1 つ前の予約。p が先頭なら NULL
    Booking *p = head;
    while (p != NULL && p->hour < booking->hour) {
        prev = p;
        p = p->next;
    }
    booking->next = p;
    if (prev == NULL) {
        return booking; // 先頭に入ったので、先頭が変わる
    }
    prev->next = booking;
    return head;
}

// 名前が name の予約を、すべて取り消す。取り消した後の先頭の予約を返す
Booking *cancel_bookings(Booking *head, const char *name) {
    Booking *prev = NULL; // p の 1 つ前の、残っている予約。無ければ NULL
    Booking *p = head;
    while (p != NULL) {
        Booking *next = p->next; // p を解放する前に、次の予約を覚えておく
        if (strcmp(p->name, name) != 0) {
            prev = p;
        } else {
            if (prev == NULL) {
                head = next;
            } else {
                prev->next = next;
            }
            free(p->name);
            free(p);
        }
        p = next;
    }
    return head;
}

// 予約の件数を返す
int count_bookings(const Booking *head) {
    int count = 0;
    const Booking *p = head;
    while (p != NULL) {
        count++;
        p = p->next;
    }
    return count;
}

// 予約の件数と、予約ごとの時刻と名前を、1 行で出力する
void print_bookings(const Booking *head) {
    printf("予約 %d 件:", count_bookings(head));
    const Booking *p = head;
    while (p != NULL) {
        printf(" %d時(%s)", p->hour, p->name);
        p = p->next;
    }
    printf("\n");
}

// すべての予約の領域を解放する
void free_bookings(Booking *head) {
    while (head != NULL) {
        Booking *next = head->next;
        free(head->name);
        free(head);
        head = next;
    }
}
```

## ポイント

- **ノードは、自分と同じ型を指す**: `struct Booking *next` は、次の予約のアドレスを入れるポインタです。最後の予約の `next` は `NULL` です。
- **つなぐ順番**: 入れる場所が決まったら、新しいノードの `next` を先につなぎ、それから、1 つ前の `next`（先頭に入れるときは先頭）を変えます。先に前を書き換えると、後ろの予約のアドレスが分からなくなることがあります。
- **新しい先頭を、戻り値で返す**: 加えても取り除いても、先頭が変わることがあります。引数の `head` はコピーなので、関数の中で書き換えても、`main` の `head` は変わりません。関数は新しい先頭のアドレスを返し、`main` が `head` に入れ直します。
- **取り除いたときは、`prev` を進めない**: `prev` は、残っているノードを指し続けます。解放したノードを `prev` にすると、解放した領域を読み書きすることになります。
- **たどる条件は `p != NULL`**: `p->next != NULL` では、最後のノードが抜けます。0 件のときは、`NULL` のポインタを読みます（初期コードの `print_bookings` の誤り）。
- **解放は、名前の領域、ノードの順**: ノードを先に解放すると、`name` を読めなくなります。ノードの `next` も、解放する前に別の変数に入れておきます（初期コードの `free_bookings` の誤り）。
- **別の書き方**: 次のように書いても正解です。
  - 先頭に入れる場合と、先頭を取り除く場合を先に片付けてから、途中を扱う。
  - 件数を数えるときと出力するときに、`for (const Booking *p = head; p != NULL; p = p->next)` でたどる。
  - 1 つの予約を解放する処理を、関数に分ける。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えて動かした場合です。どれも、ビルドで警告は出ません。「実行」の結果は、環境や実行のたびに変わることがあります。行番号は、模範解答のものです。

### 取り除いたノードを、1 つ前として覚える

95 行目の `p = next;` の前に、`prev = p;` を足した場合です。「例」の入力では、正しい出力になり、メモリの検査も通ります。取り除く予約が続いて並ばなければ、`prev` は、次に残る予約で上書きされるからです。

3 件目のテストケース「続いて並ぶ予約を取り消す」では、解放した予約の `next` に書き込みます。「実行」は、ある 1 回では、次のように異常終了しました。

```
シグナル SIGSEGV で終了しました（不正なメモリアクセス）
```

「提出」では、メモリの検査が「解放後の使用（main.c:90）」を報告します（抜粋）。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:90 in cancel_bookings
```

### 解放した後に、`next` を読む

83 行目を消して空の行にし、88・90・95 行目の `next` を `p->next` にした場合です。95 行目では、解放した後の `p` から `next` を読むことがあります。「例」の入力の「実行」では、ある 1 回では、最後の行が次のようになり、14 時の `mori` が残りました。

```
予約 2 件: 11時(sato) 14時(mori)
```

「提出」では、「解放後の使用（main.c:95）」が報告されます（抜粋）。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:95 in cancel_bookings
```

### 先頭に入れたのに、元の先頭を返す

72 行目を `return head;` にした場合です。`main` の `head` は `NULL` のままになり、どの予約もつながりません。「例」の入力では、次のように 4 行とも 0 件になり、「提出」では不正解になります。

```
予約 0 件:
予約 0 件:
予約 0 件:
予約 0 件:
```

### 最後のノードまでたどらない

115 行目を `while (p->next != NULL) {` にした場合です。「例」の入力では、次の出力になります。

```
予約 1 件:
予約 2 件: 9時(mori)
予約 3 件: 9時(mori) 11時(sato)
予約 1 件:
```

4 件目のテストケース「全部取り消してから加える」のように、予約が 0 件になると、`p` が `NULL` のまま `p->next` を読みます。「実行」は、ある 1 回では、次のように異常終了しました。

```
シグナル SIGSEGV で終了しました（不正なメモリアクセス）
```

「提出」では、「NULL や無効なアドレスへのアクセス（main.c:115）」が報告されます（抜粋）。

```
main.c:115:15: runtime error: member access within null pointer of type 'const Booking' (aka 'const struct Booking')
```

### 名前の領域を解放し忘れる

126 行目の `free(head->name);` を消して、空の行にした場合です。「例」の入力の出力は正しくても、「提出」では「メモリリーク」が報告されます。最後まで残った `sato` の名前の、5 バイトです。

```
解放されていない領域が 1 件あります（合計 5 バイト）。
```

### ノードを先に解放する

126 行目と 127 行目を入れ替えた場合です。`free(head);` の後の `free(head->name);` は、解放した領域から `name` を読みます。「例」の入力の「実行」は、ある 1 回では、正しい 4 行を出力した後に、次のように異常終了しました。

```
シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）
```

「提出」では、「解放後の使用（main.c:127）」が報告されます（抜粋）。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:127 in free_bookings
```
