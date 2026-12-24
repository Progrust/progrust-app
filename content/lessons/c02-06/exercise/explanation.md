## 考え方

1. **観察地点の並びを、ヒープに確保する**: 観察地点の数は、実行するまで分かりません。`spot_count * sizeof(Spot)` バイトの領域を確保して、`NULL` かどうかを確かめます。
2. **呼び出し元の構造体を変える関数には、アドレスを渡す**: 初期コードの `setup_spot` と `add_report` は、構造体を値で受け取っています。関数が書き換えるのはコピーなので、`spots` の中の構造体は変わりません。定義、プロトタイプ宣言、呼び出しの 3 か所を直して、ポインタで受け取ります。関数の中の `spot.counts` なども、`spot->counts` に変わります。
3. **羽数の領域は、0 から始める**: `add_report` は、今の羽数に足していくので、最初は全部が 0 でないといけません。`calloc` は、全部が 0 の領域を確保します。
4. **読むだけの関数にも、アドレスを渡す**: `print_spot` は、はじめから `const Spot *` を受け取っています。構造体をコピーせずに読み、`const` で書き換えないと約束しています。
5. **指す先、構造体の並びの順に解放する**: 地点ごとの羽数の領域を先に解放し、最後に `spots` を解放します。

## 模範解答

```c
// 観察地点ごとに、報告の回数と、鳥ごとの羽数を出力する
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

// 観察地点 1 つ分の記録
typedef struct {
    int kinds;   // 数える鳥の種類の数
    int reports; // 報告の回数
    int *counts; // 鳥ごとの羽数の並び
} Spot;

bool setup_spot(Spot *spot, int kinds);
void add_report(Spot *spot, int bird, int count);
void print_spot(const Spot *spot, int number);
void free_spots(Spot *spots, int spot_count);

int main(void) {
    int spot_count = 0; // 観察地点の数
    scanf("%d", &spot_count);

    Spot *spots = malloc(spot_count * sizeof(Spot));
    if (spots == NULL) {
        printf("メモリを確保できません\n");
        return 1;
    }

    for (int i = 0; i < spot_count; i++) {
        int kinds = 0;
        scanf("%d", &kinds);
        if (!setup_spot(&spots[i], kinds)) {
            printf("メモリを確保できません\n");
            free_spots(spots, i); // 用意できた i 地点分だけを解放する
            return 1;
        }
    }

    int number = 0; // 地点の番号
    int bird = 0;   // 鳥の番号
    int count = 0;  // 羽数
    while (scanf("%d %d %d", &number, &bird, &count) == 3) {
        add_report(&spots[number - 1], bird, count);
    }

    for (int i = 0; i < spot_count; i++) {
        print_spot(&spots[i], i + 1);
    }
    free_spots(spots, spot_count);
    return 0;
}

// 観察地点を、まだ報告の無い状態にする。領域を用意できなければ false を返す
bool setup_spot(Spot *spot, int kinds) {
    spot->kinds = kinds;
    spot->reports = 0;
    spot->counts = calloc(kinds, sizeof(int)); // 羽数は、0 から数え始める
    return spot->counts != NULL;
}

// 観察地点に、報告を 1 回分加える。bird は鳥の番号、count は羽数
void add_report(Spot *spot, int bird, int count) {
    spot->counts[bird - 1] = spot->counts[bird - 1] + count;
    spot->reports++;
}

// 観察地点の記録を、1 行で出力する。number は地点の番号
void print_spot(const Spot *spot, int number) {
    printf("地点 %d (報告 %d 回):", number, spot->reports);
    for (int i = 0; i < spot->kinds; i++) {
        printf(" %d", spot->counts[i]);
    }
    printf("\n");
}

// 先頭から spot_count 地点分の羽数の領域と、spots の領域を解放する
void free_spots(Spot *spots, int spot_count) {
    for (int i = 0; i < spot_count; i++) {
        free(spots[i].counts); // メンバーの指す先を、先に解放する
    }
    free(spots);
}
```

## ポイント

- **`.` と `->` を使い分ける**: `spots[i]` は構造体そのものなので、`spots[i].counts` のように `.` を使います。引数の `spot` は構造体を指すポインタなので、`spot->counts` のように `->` を使います。
- **アドレスを渡すと、呼び出し元を書き換えられる**: `&spots[i]` を渡すと、関数の中の `spot->reports++` が、`spots` の中の構造体を変えます。コピーされるのは、構造体全体ではなく、アドレスだけです。
- **値で渡すと、メンバーの値がコピーされる**: `counts` に入っているアドレスもコピーされるので、指す先の羽数は、コピーからでも変えられます。一方、`reports` は、コピーの中だけで増えます。構造体のコピーで起きる問題は、C3-7「浅いコピーと深いコピー」で学びます。
- **ポインタのメンバーの指す先は、構造体の外にある**: `spot_count * sizeof(Spot)` には、羽数の領域は含まれません。`Spot` の中にあるのは、アドレスだけだからです。羽数の領域は地点ごとに確保するので、地点ごとに大きさが違ってもかまいません。
- **確保した数だけ、解放する**: 並びの 1 回と、地点の数の分だけ確保するので、解放も同じ数だけ必要です。`spots` を解放すると、中の `counts` は読めなくなるので、指す先を先に解放します。
- **途中で失敗したときも、解放する**: `free_spots(spots, i)` は、途中の地点で確保に失敗したときに、用意できた分だけを解放します。
- **別の書き方**: 次のように書いても正解です。
  - `setup_spot` で `malloc` を使い、`for` で全部の要素に 0 を入れる。
  - `setup_spot` や `add_report` が、変えた構造体を戻り値で返し、`main` が `spots[i]` に代入する。構造体のコピーは増えます。
  - `spots[i]` のアドレスを、`&spots[i]` の代わりに `spots + i` と書いて渡す。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えた場合です。結果は、問題の「例」の入力で動かしたものです。「実行」の結果は、環境や実行のたびに変わることがあります。

### `add_report` が、構造体を値で受け取ったままになっている

`add_report` のプロトタイプ宣言、定義、呼び出しだけを、初期コードのままにした場合です。警告は出ません。「実行」では、羽数は合っているのに、報告の回数が 0 になります。

```
地点 1 (報告 0 回): 7 0 7
地点 2 (報告 0 回): 0 1
```

`counts` の指す先はコピーからでも変えられますが、`reports` はコピーの中だけで増えるからです。「提出」では不正解になります。メモリの誤りは報告されません。

### `setup_spot` が、構造体を値で受け取ったままになっている

`setup_spot` のプロトタイプ宣言、定義、呼び出しだけを、値で渡す形にした場合です。中で羽数の領域を確保しても、`spots` の中の構造体には入りません。`spots` の中身は、決まっていないままです。

警告は出ません。「実行」は、ある 1 回では、次の知らせを出して終わりました。

```
シグナル SIGSEGV で終了しました（不正なメモリアクセス）
```

「提出」では、メモリの検査が「未定義動作（main.c:62）」を報告します（詳しくは C3-1「未定義動作」で学びます。抜粋）。62 行目は、`add_report` で `counts` の指す先を読み書きするところです。

```
main.c:62:30: runtime error: load of misaligned address 0xbebebebebebebebe for type 'int', which requires 4 byte alignment
```

値の決まっていない `counts` を、アドレスとして使っています。

### ポインタの `spot` に `.` を使う

`add_report` の `spot->reports++;` を、`spot.reports++;` と書いた場合です。コンパイルエラーになります（抜粋）。「提出」でも同じです。

```
main.c:63:9: error: member reference type 'Spot *' is a pointer; did you mean to use '->'?
```

`spot` はポインタなので、メンバーは `->` で使います。

### `spots` だけを解放する

`free_spots` の中を、`free(spots);` だけにした場合です。「実行」の出力は正しくなりますが、`spot_count` を使っていないという警告が出ます（抜粋）。

```
main.c:76:34: warning: unused parameter 'spot_count' [-Wunused-parameter]
```

「提出」では、メモリの検査が「メモリリーク」を報告します。

```
解放されていない領域が 2 件あります（合計 20 バイト）。
```

地点ごとの羽数の領域が、解放されないまま残っています。

### `spots` を先に解放する

`free_spots` で、`free(spots);` を、羽数の領域を解放する繰り返しの前に書いた場合です。警告は出ません。「実行」は、ある 1 回では、正しい出力の後に、次の知らせを出して終わりました（抜粋）。1 行目は `free` が出したエラーで、「`free` に渡したポインタは、確保した領域のものではない」という意味です。

```
main(3957,0x1fd38d9c0) malloc: *** error for object 0x3: pointer being freed was not allocated
シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）
```

「提出」では、メモリの検査が「解放後の使用（main.c:79）」を報告します（抜粋）。79 行目は、解放した `spots` から `counts` を読むところです。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:79 in free_spots
```

### 確保する大きさの型を間違える

`malloc(spot_count * sizeof(Spot))` を、`malloc(spot_count * sizeof(int))` と書いた場合です。確保されるのは 8 バイトで、`Spot` を 2 個入れる大きさ（この環境では 32 バイト）には足りません。

警告は出ません。「実行」は、ある 1 回では、次のように壊れた数を出力した後、シグナル SIGABRT で終了しました。

```
地点 1 (報告 3 回): 9 1 42259687
地点 2 (報告 1 回): 0 0 1024 0 1024 0 0 0 0
```

「提出」では、メモリの検査が「範囲外アクセス（main.c:56）」を報告します（抜粋）。56 行目は、`setup_spot` で `spot->counts` に書き込むところです。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:56 in setup_spot
```
