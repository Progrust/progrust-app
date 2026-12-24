## 考え方

1. **必要な数を決める**: 動きを加える前に、加えた後に全部で何個になるかを計算します。いまの長さに、加える数を足した数です。
2. **足りないときだけ、入るまで容量を 2 倍にする**: 必要な数が容量以下なら、何もしません。足りないときは、必要な数が入るまで 2 倍を繰り返します。一度にいくつも加えるので、1 回 2 倍にするだけでは足りないことがあります。
3. **`realloc` で広げて、戻り値を入れ直す**: 戻り値が `NULL` でないことを確かめてから、`beats` に入れます。
4. **加えてから、長さを増やす**: 末尾の空きに書き込んで、`length` を増やします。
5. **消すときは、長さだけを減らす**: 領域も容量も、そのままにします。
6. **使い終わったら、解放する**: `beats` の領域を、最後に 1 回解放します。

## 模範解答

```c
// 振り付けの操作のたびに、動きの数と、容量と、拍数の並びを出力し、最後に合計を出力する
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>

// 振り付け。動きごとの拍数を、順に並べたもの
typedef struct {
    int *beats;   // 拍数の並び
    int length;   // いま入っている動きの数
    int capacity; // 領域に入る動きの数（容量）
} Dance;

bool reserve(Dance *dance, int needed);
bool add_moves(Dance *dance, int count);
bool repeat_moves(Dance *dance, int count);
void print_dance(const Dance *dance);
int total_beats(const Dance *dance);

int main(void) {
    Dance dance = {NULL, 0, 0};
    int operation = 0; // 操作の番号
    int count = 0;     // 動きの数
    while (scanf("%d %d", &operation, &count) == 2) {
        bool ok = true;
        if (operation == 1) {
            ok = add_moves(&dance, count);
        } else if (operation == 2) {
            ok = repeat_moves(&dance, count);
        } else {
            dance.length = dance.length - count; // 領域は、そのまま残す
        }
        if (!ok) {
            printf("メモリを確保できません\n");
            free(dance.beats);
            return 1;
        }
        print_dance(&dance);
    }
    printf("合計 %d 拍\n", total_beats(&dance));
    free(dance.beats);
    return 0;
}

// 動きが全部で needed 個入るようにする。領域を広げられなければ false を返す
bool reserve(Dance *dance, int needed) {
    if (needed <= dance->capacity) {
        return true;
    }
    int capacity = dance->capacity;
    if (capacity == 0) {
        capacity = 4;
    }
    while (capacity < needed) {
        capacity = capacity * 2;
    }
    int *beats = realloc(dance->beats, capacity * sizeof(int));
    if (beats == NULL) {
        return false;
    }
    dance->beats = beats; // 領域が移ったときのために、必ず入れ直す
    dance->capacity = capacity;
    return true;
}

// count 個の動きの拍数を読み、末尾に加える。領域を広げられなければ false を返す
bool add_moves(Dance *dance, int count) {
    if (!reserve(dance, dance->length + count)) {
        return false;
    }
    for (int i = 0; i < count; i++) {
        scanf("%d", &dance->beats[dance->length + i]);
    }
    dance->length = dance->length + count;
    return true;
}

// 末尾の count 個と同じ動きを、同じ順に、もう一度末尾に加える。領域を広げられなければ false を返す
bool repeat_moves(Dance *dance, int count) {
    if (!reserve(dance, dance->length + count)) {
        return false;
    }
    for (int i = 0; i < count; i++) {
        dance->beats[dance->length] = dance->beats[dance->length - count];
        dance->length++;
    }
    return true;
}

// 動きの数と、容量と、動きごとの拍数を、1 行で出力する
void print_dance(const Dance *dance) {
    printf("動き %d 個 (容量 %d):", dance->length, dance->capacity);
    for (int i = 0; i < dance->length; i++) {
        printf(" %d", dance->beats[i]);
    }
    printf("\n");
}

// いま入っている動きの、拍数の合計を返す
int total_beats(const Dance *dance) {
    int total = 0;
    for (int i = 0; i < dance->length; i++) {
        total = total + dance->beats[i];
    }
    return total;
}
```

## ポイント

- **長さと容量は、別の数**: 出力や合計に使うのは、いま入っている数の `length` です。領域を広げるかどうかを決めるのに使うのは、入る数の `capacity` です。
- **広げるたびに、アドレスを入れ直す**: `realloc` は、領域を別の場所へ移すことがあります。`beats` には、返ってきたアドレスを入れます。
- **戻り値は、まず別の変数で受ける**: 広げられなかったときも、元の領域のアドレスが `beats` に残ります。そのため、`main` で解放できます。
- **はじめの確保を、分けて書かなくてよい**: `NULL` を渡された `realloc` は、`malloc` と同じ働きをします。`beats` が `NULL` の状態から、同じ 1 行で始められます。
- **消すのは、長さを減らすだけ**: 残った領域は、次に加えるときに使えます。
- **`free` は、最後の 1 回**: 領域が移ったときの元の領域は、`realloc` が解放します。
- **広げる処理を `reserve` にまとめる**: `add_moves` と `repeat_moves` の両方から使えます。
- **写しながら長さを増やす**: `repeat_moves` は、1 つ写すたびに `length` を増やします。`dance->length - count` が、次に写す元の添字になります。
- **別の書き方**: 次のように書いても正解です。
  - `reserve` で、`beats` が `NULL` のときだけ `malloc` を使い、それ以外では `realloc` を使う。
  - `reserve` で、`malloc` で新しい領域を確保し、`for` で中身を写して、古い領域を `free` する。
  - `repeat_moves` で、はじめの長さを変数 `old_length` に取っておき、`dance->beats[old_length + i] = dance->beats[old_length - count + i];` のように写して、最後に `length` をまとめて増やす。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えた場合です。どれも、ビルドで警告は出ません。「実行」の結果は、環境や実行のたびに変わることがあります。行番号は模範解答のもので、行を足した例では、その分ずれます。

### 必要な数に、いまの長さを足し忘れる

`add_moves` で、`reserve(dance, count)` と、加える数だけを渡した場合です。3 つ目のテストケースの入力では、「実行」の並びは正しく見えますが、最後の操作の行が、次のようになります。容量より、動きの数のほうが多くなっています。

```
動き 9 個 (容量 8): 1 2 3 4 5 6 7 8 9
```

「提出」では、メモリの検査が「範囲外アクセス（main.c:71）」を報告します（抜粋）。71 行目は、`add_moves` で拍数を読み込むところです。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:71 in add_moves
```

### 容量を 1 回しか 2 倍にしない

`reserve` の `while (capacity < needed)` を、`if (capacity < needed)` と書いた場合です。2 つ目のテストケースの入力では、容量が足りないままになり、「実行」では、並びの途中の数が壊れます。2 行目は、ある 1 回では次のようになりました（正しくは、容量が 32 で、9 個目と 18 個目が 1 です）。

```
動き 18 個 (容量 16): 4 4 8 2 2 4 8 16 0 4 4 8 2 2 4 8 16 0
```

「提出」では、メモリの検査が「範囲外アクセス（main.c:71）」を報告します（抜粋）。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:71 in add_moves
```

### `realloc` の戻り値を `beats` に入れ直さない

`reserve` の `dance->beats = beats;` を消して、空の行にした場合です。「例」の入力で、`beats` は `NULL` のままになります。「実行」は、ある 1 回では、次の知らせを出して終わりました。

```
シグナル SIGSEGV で終了しました（不正なメモリアクセス）
```

「提出」では、メモリの検査が「NULL や無効なアドレスへのアクセス（main.c:70）」を報告します。書き込むのは 71 行目の `scanf` ですが、この環境の clang は、その `for` の行である 70 行目を報告します。

### 合計を、容量の分まで足す

`total_beats` の `i < dance->length` を、`i < dance->capacity` と書いた場合です。「例」の入力では、「実行」の最後の行が、次のようになります。消した動きが、領域に残っているためです。

```
合計 32 拍
```

「提出」では、メモリの検査が「未定義動作（main.c:102）」を報告します（抜粋。詳しくは C3-1「未定義動作」で学びます）。

```
main.c:102:23: runtime error: signed integer overflow: -1094795554 + -1094795586 cannot be represented in type 'int'
```

空きの中身は決まっていません。C2-5「ヒープと malloc・free」で見たような大きな負の数を足して、`int` があふれています。

### 広げる前のアドレスを取っておく

`repeat_moves` で、`reserve` を呼ぶ前に、次の 1 行で写す元のアドレスを取っておき、繰り返しの中で `from[i]` を読んだ場合です。

```c
const int *from = &dance->beats[dance->length - count];
```

「例」の入力では、「実行」の 2 行目が、ある 1 回では次のように壊れました。

```
動き 5 個 (容量 8): 8 8 4 0 2
```

「提出」では、メモリの検査が「解放後の使用（main.c:84）」を報告します（抜粋）。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:84 in repeat_moves
```

`reserve` で領域が移ると、`from` は元の領域を指したままになります。元の領域は、`realloc` が解放しています。詳しくは C3-6「無効になるポインタ」で学びます。

### 大きさに `sizeof(int)` を掛け忘れる

`realloc(dance->beats, capacity)` と書くと、確保されるのは `capacity` バイトだけです。「例」の入力では、「実行」の出力が正しく見えても、「提出」では「範囲外アクセス（main.c:71）」が報告されます。

### 解放し忘れる

`main` の終わりの `free(dance.beats);` を書かないと、出力は正しくても、「提出」では「メモリリーク」が報告されます。「例」の入力での報告は、次のとおりです。

```
解放されていない領域が 1 件あります（合計 32 バイト）。
```
