## 考え方

1. **配点の合計を直す**: `sum_of` の引数 `points` は、配列ではなくポインタです。関数の中の `sizeof(points)` はポインタの大きさ（この環境では 8 バイト）になるので、`int` の大きさ（この環境では 4 バイト）で割ると 2 になり、先頭の 2 問分しか足していませんでした。要素数はアドレスからは分からないので、引数 `count` で受け取ります。プロトタイプ宣言、定義、呼び出しの 3 か所を直します。
2. **`score_of` を書く**: 渡されたアドレスを先頭として、`count` 問だけ比べます。合っていた問題の数も数えておき、`count` と同じなら、5 点を足します。
3. **大問 2 には、途中のアドレスを渡す**: `score_of` は「先頭から `count` 問」を採点する関数ですが、何を先頭にするかは、呼び出し元が決められます。正解・解答・配点の 3 つとも `first` だけ進んだアドレスを渡し、問題の数には、残りの `total - first` を渡します。
4. **最初の間違いの番号を求める**: 2 つのポインタを進める繰り返しが止まったとき、`a` は、最初に間違えた文字を指しています。間違いがなければ、終端の `'\0'` を指しています。`a - answer` は、先頭からいくつ進んだかなので、1 を足すと問題の番号になります。

## 模範解答

```c
// 小テストの解答を採点して、大問ごとの得点と、最初に間違えた問題の番号を出力する
#include <stdio.h>
#include <string.h>

int sum_of(const int *points, int count);
int score_of(const char *key, const char *answer, const int *points, int count);

int main(void) {
    char key[21] = ""; // 正解
    int first = 0;     // 大問 1 の問題の数
    scanf("%20s %d", key, &first);

    int total = strlen(key); // 問題の数
    int points[20] = {0};    // 配点
    for (int i = 0; i < total; i++) {
        scanf("%d", &points[i]);
    }
    printf("配点の合計: %d 点\n", sum_of(points, total));

    char answer[21] = ""; // 1 人分の解答
    int number = 0;       // 何人目か
    while (scanf("%20s", answer) == 1) {
        number++;
        int part1 = score_of(key, answer, points, first); // 大問 1 の得点
        // 大問 2 は、先頭から first 個だけ進んだところから始まる
        int part2 = score_of(key + first, answer + first, points + first, total - first);
        printf("%d 人目: 大問1 %d 点, 大問2 %d 点, ", number, part1, part2);

        // 正解と違う文字か、解答の終わりまで、2 つのポインタを一緒に進める
        const char *a = answer;
        const char *k = key;
        while (*a != '\0' && *a == *k) {
            a++;
            k++;
        }
        if (*a == '\0') {
            printf("間違いなし\n");
        } else {
            int index = a - answer; // 最初に間違えた問題の添字
            printf("最初の間違い %d 問目\n", index + 1);
        }
    }
    return 0;
}

// 配点 points の、先頭から count 問分の合計を返す
int sum_of(const int *points, int count) {
    int sum = 0;
    for (int i = 0; i < count; i++) {
        sum = sum + points[i];
    }
    return sum;
}

// 正解 key と解答 answer を、先頭から count 問だけ比べて、得点を返す
int score_of(const char *key, const char *answer, const int *points, int count) {
    int score = 0;
    int correct = 0; // 正解した問題の数
    for (int i = 0; i < count; i++) {
        if (answer[i] == key[i]) {
            score = score + points[i];
            correct++;
        }
    }
    if (correct == count) {
        score = score + 5; // count 問に全部正解したときのボーナス
    }
    return score;
}
```

## ポイント

- **配列の名前を渡すと、先頭の要素のアドレスだけが渡る**: `score_of(key, answer, points, first)` で渡るのは、3 つの配列の、先頭の要素のアドレスです。`score_of` は、渡されたアドレスを先頭として `count` 個を読むので、`key + first` を渡せば、大問 2 の最初の問題から読みます。
- **ポインタの足し算は、要素の数で進む**: `points + first` は `int` を `first` 個分、`key + first` は `char` を `first` 個分だけ先のアドレスです。進むバイト数は型で変わりますが、書き方は同じです。
- **`points[i]` は `*(points + i)` と同じ意味**: 途中のアドレスを受け取っても、`points[0]` は、そのアドレスにある要素です。そのため、関数の中は、先頭を渡したときと同じ書き方で動きます。
- **要素数は、引数で渡す**: 関数はアドレスしか受け取らないので、`sum_of` にも `score_of` にも、何個読むかを引数で渡します。
- **ポインタの引き算**: `a - answer` は、`a` と `answer` が要素いくつ分離れているかで、0 から数える添字と同じです。問題の番号は 1 からなので、1 を足します。
- **文字列には終わりの印がある**: `a` を進める繰り返しは、終端の `'\0'` で止まれるので、要素数が要りません。
- **別の書き方**: 次のように書いても正解です。
  - `key + first` の代わりに `&key[first]` と書く（`answer`・`points` も同じ）。
  - `score_of` や `sum_of` の中を、添字ではなく、`*(points + i)` や、ポインタを進める形で書く。
  - `sum_of` の呼び出しに、`main` で計算した `sizeof(points) / sizeof(points[0])` を渡す。この値は 20 ですが、使っていない要素は 0 なので、合計は変わりません。
  - 最初の間違いの番号を、引き算ではなく、添字を使う繰り返しで求め直す。
  - 間違いがないことを、`a - answer` が `total` と同じかどうかで調べる。
  - `score_of` で、正解した数を数える代わりに、間違いを見つけたら値を変える変数を使う。

## よくある間違い

次の例は、模範解答の一部だけを、挙げたとおりに変えた場合です。断りがなければ、出力は、問題の「例」の 1 つ目の入力で動かした結果です。多くは、警告が出ず、「実行」も最後まで進むので、出力を手がかりにします。

### `sum_of` の `sizeof` をそのままにする

`sum_of` が、初期コードのままの場合です。コンパイラは、次の警告を出します（抜粋）。

```
main.c:48:32: warning: 'sizeof (points)' will return the size of the pointer, not the array itself [-Wsizeof-pointer-div]
```

配点の合計が、先頭の 2 問分になります（1 行目だけを載せています）。

```
配点の合計: 4 点
```

### 大問 2 にも、先頭のアドレスを渡す

大問 2 を、`score_of(key, answer, points, total - first)` で求めた場合です。問題の数だけを変えても、読み始める場所は変わらないので、大問 2 として、先頭の 5 問を採点してしまいます。

```
配点の合計: 50 点
1 人目: 大問1 12 点, 大問2 22 点, 間違いなし
2 人目: 大問1 4 点, 大問2 14 点, 最初の間違い 3 問目
```

### 大問 2 の得点を、全体の得点から引いて求める

大問 2 を、`score_of(key, answer, points, total) - part1` で求めた場合です。ボーナスは大問ごとに決まるので、引き算では、大問 2 の得点になりません。1 人目は、大問 2 のボーナスの 5 点が入らず、43 点になります。

```
配点の合計: 50 点
1 人目: 大問1 12 点, 大問2 43 点, 間違いなし
2 人目: 大問1 4 点, 大問2 33 点, 最初の間違い 3 問目
```

### 大問 2 に、残りの数ではなく `total` を渡す

大問 2 を、`score_of(key + first, answer + first, points + first, total)` で求めた場合です。最後の問題より後ろまで、`first` 個分多く読みますが、「例」の入力では、正しい出力と同じになります。多く読んだ場所は、正解と解答の文字がどちらも `'\0'` なので正解と数えられ、配点は 0 だからです。

問題の数が 20 で、大問 1 が 12 問の入力では、「実行」で、大問 2 の得点がとても大きい値になりました（ある 1 回の実行の結果です）。「提出」では、メモリの検査が「範囲外アクセス（main.c:61）」を報告します（抜粋）。

```
SUMMARY: AddressSanitizer: stack-buffer-overflow main.c:61 in score_of
```

### `points` を、バイト数の分だけ進める

`int` が 4 バイトなので 4 倍すると考えて、大問 2 に `points + first * 4` を渡した場合です。`points + first` は、もう `int` を `first` 個分進んだアドレスなので、4 倍すると進みすぎます。「例」の入力では、配点が入っていない要素を読みます。

```
配点の合計: 50 点
1 人目: 大問1 12 点, 大問2 5 点, 間違いなし
2 人目: 大問1 4 点, 大問2 0 点, 最初の間違い 3 問目
```

問題の数が 20 で、大問 1 が 12 問の入力では、配列の外を読むので、「提出」で「範囲外アクセス（main.c:26）」になります（抜粋）。

```
main.c:26:66: runtime error: index 48 out of bounds for type 'int[20]'
```

### 番号に 1 を足し忘れる

`index + 1` の代わりに、`index` を出力した場合です。引き算の結果は 0 から数えた値なので、番号が 1 小さくなります。

```
配点の合計: 50 点
1 人目: 大問1 12 点, 大問2 48 点, 間違いなし
2 人目: 大問1 4 点, 大問2 33 点, 最初の間違い 2 問目
```

### 引き算の結果を、そのまま `%d` に渡す

`int` の変数 `index` を使わずに、`printf("最初の間違い %d 問目\n", a - answer + 1);` と書いた場合です。ポインタの引き算の結果は、この環境では `long` なので、次の警告が出ます（抜粋）。

```
main.c:39:54: warning: format specifies type 'int' but the argument has type 'long' [-Wformat]
```

この実行では表示が正しく見えましたが、書式と引数の型が合っていないので、模範解答のように、`int` の変数に入れてから出力します。
