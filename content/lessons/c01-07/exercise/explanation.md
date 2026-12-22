## 考え方

次の順に組み立てます。

1. **料金を求める関数を書く**: `parking_fee` は、30 分がいくつあるかを数え、端数があれば 1 つ足して、200 円を掛けます。2000 円を超えるときは、2000 を返します。
2. **時間を出力する関数を書く**: `print_time` は、分を 60 で割った商を「時間」、余りを「分」にして出力します。返す値は無いので、戻り値の型は `void` です。
3. **プロトタイプ宣言を書く**: 関数を `main` の後ろに定義するので、`main` の前に、宣言を並べます。
4. **割引が料金に反映されるようにする**: `use_coupon` が割引後の料金を返し、`main` がそれを `fee` に代入します。
5. **合計を覚えておけるようにする**: `total` の宣言を、`while` の前に移します。

1〜3 の足りないところと、5 の誤りは、コンパイルエラーが手がかりになります。4 の誤りは、警告もエラーも出ません。実行して、出力を例と比べると気づけます。

## 模範解答

```c
// 駐車場の車ごとの時間と料金と、最後に、全部の車の料金の合計を出力する
#include <stdio.h>

int parking_fee(int minutes);
int use_coupon(int fee);
void print_time(int minutes);

int main(void) {
    int minutes = 0; // 止めた時間（分）
    int coupon = 0;  // 割引券（1 なら使う。0 なら使わない）
    int total = 0;   // 料金の合計（円）

    while (scanf("%d %d", &minutes, &coupon) == 2) {
        int fee = parking_fee(minutes);
        if (coupon == 1) {
            fee = use_coupon(fee);
        }
        total = total + fee;

        print_time(minutes);
        printf(": %d 円\n", fee);
    }

    printf("合計: %d 円\n", total);
    return 0;
}

// 止めた時間（分）から、割引前の料金を求めて返す
int parking_fee(int minutes) {
    int units = minutes / 30; // 30 分がいくつあるか
    if (minutes % 30 != 0) {
        units = units + 1;
    }

    int fee = units * 200;
    if (fee > 2000) {
        return 2000;
    }
    return fee;
}

// 割引券を使った後の料金を返す
int use_coupon(int fee) {
    if (fee < 300) {
        return 0;
    }
    return fee - 300;
}

// 止めた時間を「3 時間 0 分」の形で出力する（改行はしない）
void print_time(int minutes) {
    printf("%d 時間 %d 分", minutes / 60, minutes % 60);
}
```

`parking_fee` の 30 分の数は、`(minutes + 29) / 30` でも求められます。整数の除算は小数を切り捨てるので、先に 29 を足しておくと、端数が切り上げになります。

## ポイント

- **値を返す関数と、`void` の関数**: `parking_fee` と `use_coupon` は、求めた料金を呼び出し元で使うので、値を返します。`print_time` は出力するだけなので、`void` です。
- **途中の `return`**: `parking_fee` は、2000 円を超えるときに `return 2000;` で終わります。その場合、後ろの `return fee;` は実行されません。
- **プロトタイプ宣言**: コンパイラはファイルを上から順に読むので、後ろで定義する関数は、先に宣言しておきます。関数の定義を `main` の前に書けば、定義が宣言を兼ねるので、プロトタイプ宣言は要りません。
- **引数は値のコピー**: `use_coupon` の `fee` は、`main` の `fee` の値をコピーした、別の変数です。割引後の料金は戻り値で返し、呼び出し元で `fee = use_coupon(fee);` のように代入します。呼び出し元の変数を、関数の中から直接書き換える方法は、C2-2「ポインタと関数」で学びます。
- **スコープ**: `total` は、繰り返しの後でも使うので、`while` の前で宣言します。`while` の波括弧の中で宣言した変数は、波括弧の中だけで使え、繰り返しの 1 回ごとに新しく用意されるので、合計を覚えておけません。
- **同じ名前の変数**: `fee` という名前は、`main`・`parking_fee`・`use_coupon` にありますが、スコープが違うので、それぞれ別の変数です。

## よくある間違い

次の例は、模範解答の一部だけを、挙げたとおりに変えた場合です。どれも、正しいプログラムではありません。出力は、問題の「例」の 2 台を入力したときのものです。

### プロトタイプ宣言を書かない

模範解答から、`main` の前の 3 つの宣言と、その後の空行を消した場合です。3 つの関数の呼び出しが、どれも `call to undeclared function`（宣言していない関数を呼び出している）のコンパイルエラーになります。`print_time` では、続けて `conflicting types for 'print_time'`（型が食い違う）のエラーも出ます。下は、出力の一部です（ほかの行は省いています）。

```
main.c:10:19: error: call to undeclared function 'parking_fee'; ISO C99 and later do not support implicit function declarations [-Wimplicit-function-declaration]
main.c:47:6: error: conflicting types for 'print_time'
main.c:16:9: note: previous implicit declaration is here
```

2 つ目のエラーは、次の理由で出ます。この clang は、宣言の無い呼び出しをエラーにしたうえで、`int` を返す関数の宣言があったものとみなして、先へ読み進めます。そのため、後ろにある、値を返さない（`void` の）`print_time` の定義と、型が食い違います。`print_time` の定義が誤っているわけではありません。どちらのエラーも、プロトタイプ宣言を書けば消えます。

### 引数を変えただけで、割引したつもりになる

```c
void use_coupon(int fee) {
    fee = fee - 300;
    if (fee < 0) {
        fee = 0;
    }
}
```

宣言の `int use_coupon(int fee);` を `void use_coupon(int fee);` にし、呼び出しを `use_coupon(fee);` にした場合です。警告は出ませんが、書き換わるのは `use_coupon` の `fee` だけで、`main` の `fee` は変わりません。

```
0 時間 40 分: 400 円
3 時間 0 分: 1200 円
合計: 1600 円
```

`use_coupon` が値を返すようにしても、呼び出し元で `fee = ` を書かずに `use_coupon(fee);` とだけ書くと、同じ出力になります。こちらも警告は出ません。

### `while` の中の `total` の宣言を消し忘れる

```c
    while (scanf("%d %d", &minutes, &coupon) == 2) {
        int total = 0; // 消し忘れた宣言
```

`while` の前の宣言を足して、中の宣言も残した場合です。警告は出ず、車ごとの行は正しいのに、合計が 0 円になります。

```
0 時間 40 分: 400 円
3 時間 0 分: 900 円
合計: 0 円
```

中の `total` は、外の `total` とは別の変数です。中では同じ名前の外の変数が隠れるので、料金は中の `total` に足され、外の `total` は 0 のままです。

### `parking_fee` の最後の `return fee;` を忘れる

コンパイルはできますが、次の警告が出ます。

```
main.c:39:1: warning: non-void function does not return a value in all control paths [-Wreturn-type]
   39 | }
      | ^
1 warning generated.
```

値を返す関数なのに、`return` を通らずに終わる場合がある、という意味です。2000 円以下の料金のときは、戻り値が決まっていないので、料金も決まっていない値になります。次は、ある環境での 1 回の結果です。実行するたびに変わることもあります。

```
0 時間 40 分: 1 円
3 時間 0 分: 0 円
合計: 1 円
```
