## 考え方

1. **入る量を読む**: `read_capacities` の引数 `red_max` と `blue_max` は、`main` の変数のアドレスが入ったポインタです。`scanf` に要るのは、値を書き込む変数のアドレスなので、`&` を付けずに、そのまま渡します。
2. **水を移す処理を、1 つの関数にする**: 操作 5 と 6 は、向きが逆なだけの同じ処理です。`pour` に 2 つの水の量のアドレスを渡せば、`pour(&red, &blue, blue_max);` と `pour(&blue, &red, red_max);` で、どちらの向きにも使えます。水を移すと 2 つの変数の値が両方変わるので、値ではなく、アドレスを渡します。
3. **移す量を、書き換える前に決める**: 移す量は、「移す側の水」と「受ける側の空き」の、小さいほうです。先にこの量を決めてから、移す側から引き、受ける側に足します。
4. **合計と差を、ポインタで返す**: `summarize` は、`red` と `blue` の指す先を読むだけにして、結果を `*total` と `*diff` に書き込みます。

初期コードの `summarize` は、`*red = *red + *blue;` で、`const` を付けたポインタの指す先に書き込んでいました。そのため、`error: read-only variable is not assignable` というコンパイルエラーになります。合計は `*total` に書き込めばよく、`*red` を書き換える必要はありません。

## 模範解答

```c
// 2 つの水差しで操作をした後の、水の量と、その合計と差を出力する
#include <stdio.h>

void read_capacities(int *red_max, int *blue_max);
void pour(int *from, int *to, int to_max);
void summarize(const int *red, const int *blue, int *total, int *diff);

int main(void) {
    int red_max = 0;  // 赤い水差しに入る量
    int blue_max = 0; // 青い水差しに入る量
    read_capacities(&red_max, &blue_max);

    int red = 0;    // 赤い水差しの水の量
    int blue = 0;   // 青い水差しの水の量
    int action = 0; // 操作の番号
    while (scanf("%d", &action) == 1) {
        if (action == 1) {
            red = red_max;
        } else if (action == 2) {
            blue = blue_max;
        } else if (action == 3) {
            red = 0;
        } else if (action == 4) {
            blue = 0;
        } else if (action == 5) {
            pour(&red, &blue, blue_max);
        } else if (action == 6) {
            pour(&blue, &red, red_max);
        }
    }

    int total = 0; // 水の量の合計
    int diff = 0;  // 水の量の差
    summarize(&red, &blue, &total, &diff);
    printf("赤: %d L\n", red);
    printf("青: %d L\n", blue);
    printf("合計: %d L\n", total);
    printf("差: %d L\n", diff);
    return 0;
}

// 2 つの水差しに入る量を、標準入力から読む
void read_capacities(int *red_max, int *blue_max) {
    scanf("%d %d", red_max, blue_max); // どちらもポインタなので、そのまま渡す
}

// from の水を、from が空になるか、to がいっぱいになるまで、to に移す
void pour(int *from, int *to, int to_max) {
    int amount = to_max - *to; // 移す量。まず、to の空きと同じにする
    if (*from < amount) {
        amount = *from; // from の水が空きより少なければ、全部を移す
    }
    *from = *from - amount;
    *to = *to + amount;
}

// 2 つの水差しの水の量の、合計と差を求める
void summarize(const int *red, const int *blue, int *total, int *diff) {
    *total = *red + *blue;
    if (*red > *blue) {
        *diff = *red - *blue;
    } else {
        *diff = *blue - *red;
    }
}
```

## ポイント

- **ポインタを渡して、呼び出し元の変数を書き換える**: `pour(&red, &blue, blue_max);` では、`red` と `blue` のアドレスがコピーされて、`from` と `to` に入ります。`*from` と `*to` に書き込むと、`main` の `red` と `blue` が変わります。`to_max` は読むだけなので、値を渡します。
- **`scanf` に要るのはアドレス**: `main` の `action` はふつうの変数なので、`&action` と書きます。`read_capacities` の `red_max` はもうポインタなので、`red_max` とだけ書きます。
- **2 つの結果をポインタで返す**: `return` で返せる値は 1 つだけです。`summarize` は、`main` が用意した `total` と `diff` のアドレスを受け取り、そこに 2 つの結果を書き込みます。
- **`const` を付けたポインタ**: `const int *red` は、`red` の指す先を読むだけで、書き換えないという約束です。
- **別の書き方**: 次のように書いても正解です。
  - `pour` に、受ける側に入る量ではなく、空きの量を渡す。
  - `pour` の中で、移す量を `if`・`else` で決める。
  - `pour` の引数の順番を変える。
  - `pour` を `main` より前に定義して、プロトタイプ宣言を省く。
  - `read_capacities` で、`int` の変数に読んでから、`*red_max` と `*blue_max` に代入する。
  - `summarize` の `red` と `blue` を、ポインタではなく値で受け取る（`int red, int blue` にして、`summarize(red, blue, &total, &diff);` と呼び出す）。読むだけの `int` なので、値のコピーで足ります。

## よくある間違い

次の例は、模範解答の一部だけを、挙げたとおりに変えた場合です。出力は、問題の「例」の 1 つ目の入力で動かした結果です。どの例も、メモリの検査は何も報告しないので、警告と出力を手がかりにします。

### `pour` に値を渡す

`pour` の引数を `int from, int to` にして、`pour(red, blue, blue_max);` のように呼んだ場合です。`from` と `to` は `red` と `blue` の値のコピーなので、書き換えても、呼び出し元の変数は変わりません。コンパイラの警告は出ません。

```
赤: 0 L
青: 3 L
合計: 3 L
差: 3 L
```

### `scanf` に `&red_max` と `&blue_max` を渡したままにする

初期コードのもう 1 つの誤りです。`&red_max` は、`main` の変数のアドレスではなく、ポインタの変数 `red_max` 自身のアドレスです。コンパイラは、次の警告を出します（抜粋）。`int **` は、「`int *` の変数の、アドレスの型」です。

```
main.c:44:20: warning: format specifies type 'int *' but the argument has type 'int **' [-Wformat]
main.c:44:30: warning: format specifies type 'int *' but the argument has type 'int **' [-Wformat]
```

警告があっても実行はできますが、`main` の `red_max` と `blue_max` には、入る量が書き込まれません。ある 1 回の実行では、次の出力になりました。型の合わない `scanf` の結果は決まっていないので、いつもこうなるとは限りません。

```
赤: 0 L
青: 0 L
合計: 0 L
差: 0 L
```

### `const` を外して、コンパイルエラーを消す

`summarize` で、先に差を求め、その後ろに初期コードの `*red = *red + *blue;` と `*total = *red;` を残したうえで、引数 `red` の `const` を、プロトタイプ宣言と定義の両方から外した場合です。コンパイルは通り、警告も出ませんが、`main` の `red` が合計の値に変わります。

```
赤: 6 L
青: 1 L
合計: 6 L
差: 4 L
```

`const` をプロトタイプ宣言か定義の片方だけから外すと、`error: conflicting types for 'summarize'`（宣言と定義で型が合わない）というコンパイルエラーになります。コンパイルエラーは、`const` を外すのではなく、指す先に書き込んでいる処理を直して解決します。

### `pour` で、先に受ける側を書き換えてから、残りを計算する

`pour` の中身を、次のようにした場合です。

```c
    *to = *to + *from;
    *from = 0;
    if (*to > to_max) {
        *to = to_max;
        *from = *to - to_max;
    }
```

`*to = to_max;` の後で `*to - to_max` を計算するので、移す側に残る量がいつも 0 になり、入りきらない水が消えてしまいます。コンパイラの警告は出ません。

```
赤: 5 L
青: 0 L
合計: 5 L
差: 5 L
```
