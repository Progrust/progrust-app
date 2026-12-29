## 考え方

1. **大きさを決めた配列を、ヒープの領域に替える**: 参加者の人数と選択肢の数は、実行するまで分かりません。`answers[30]` と `counts[10]` では、足りないことがあります。`<stdlib.h>` を取り込み、`malloc` か `calloc` で、必要な大きさの領域を確保します。確保できたかは、使う前に `NULL` かどうかで確かめます。
2. **関数から返す人数は、ヒープに置く**: `count_answers` のローカル変数の配列は、関数から戻ると、スタックフレームと一緒に消えます。ヒープの領域は、戻っても残るので、先頭のアドレスを返して使えます。
3. **人数は、0 から数え始める**: `malloc` した直後の中身は、決まっていません。`counts[...]++` で数えるので、最初に全部を 0 にする必要があります。`calloc` は、全部が 0 の領域を確保します。
4. **多数派の番号を出力する**: `most_chosen` に `counts` を渡して、多数派の選択肢の番号を受け取ります。次に `answers` を順に調べて、その番号を答えた参加者の番号を出力します。
5. **使い終わった所で、解放する**: `counts` は設問ごとに確保するので、その設問の出力が終わったら解放します。`answers` は、次の設問の回答を読むためにも使うので、繰り返しの後で解放します。

## 模範解答

```c
// アンケートの設問ごとに、選択肢ごとの人数と、多数派の参加者の番号を出力する
#include <stdio.h>
#include <stdlib.h>

int *count_answers(const int *answers, int people, int choices);
int most_chosen(const int *counts, int choices);

int main(void) {
    int people = 0; // 参加者の人数
    scanf("%d", &people);

    int *answers = malloc(people * sizeof(int)); // 1 つの設問への、全員の回答
    if (answers == NULL) {
        printf("メモリを確保できません\n");
        return 1;
    }

    int number = 0;  // 何問目か
    int choices = 0; // 選択肢の数
    while (scanf("%d", &choices) == 1) {
        number++;
        for (int i = 0; i < people; i++) {
            scanf("%d", &answers[i]);
        }

        int *counts = count_answers(answers, people, choices);
        if (counts == NULL) {
            printf("メモリを確保できません\n");
            free(answers);
            return 1;
        }

        printf("設問 %d\n", number);
        for (int i = 0; i < choices; i++) {
            printf("%d 番: %d 人\n", i + 1, counts[i]);
        }

        int most = most_chosen(counts, choices);
        printf("多数派:");
        for (int i = 0; i < people; i++) {
            if (answers[i] == most) {
                printf(" %d", i + 1);
            }
        }
        printf("\n");
        free(counts); // 次の設問では、新しい領域を使う
    }

    free(answers);
    return 0;
}

// 選択肢ごとの人数を数え、その並びの先頭のアドレスを返す
// 確保できなかったときは NULL を返す。使い終わったら、呼び出し元が free で解放する
int *count_answers(const int *answers, int people, int choices) {
    int *counts = calloc(choices, sizeof(int)); // 人数は、0 から数え始める
    if (counts == NULL) {
        return NULL;
    }
    for (int i = 0; i < people; i++) {
        counts[answers[i] - 1]++;
    }
    return counts;
}

// いちばん多く選ばれた選択肢の番号を返す。同じ人数なら、番号の小さいほうを返す
int most_chosen(const int *counts, int choices) {
    int most = 0;
    for (int i = 1; i < choices; i++) {
        if (counts[i] > counts[most]) {
            most = i;
        }
    }
    return most + 1;
}
```

## ポイント

- **要素数と `sizeof` で、大きさを決める**: 大きさは入力で決まります。`malloc` には、`people * sizeof(int)` のように、要素数に 1 つ分の大きさを掛けたバイト数を渡します。`calloc` には、要素数と 1 つ分の大きさを、分けて渡します。
- **関数から返した領域は、受け取った側が解放する**: `counts` は、`count_answers` から戻った後も使うので、ヒープに置きます。解放するのは、アドレスを受け取った `main` です。
- **解放する場所は、最後に使う所で決まる**: `counts` は設問ごとに確保するので、繰り返しの中で解放します。`answers` は使い回すので、繰り返しの後で解放します。
- **途中で終わるときも、解放する**: `counts` の確保に失敗したときは、先に確保した `answers` も解放してから終わります。
- **`malloc` で足りるか、`calloc` が要るか**: `counts` は、0 から数えるので `calloc` を使います。`answers` は、読む前に全部の要素に `scanf` で値を入れるので、`malloc` で足ります。
- **別の書き方**: 次のように書いても正解です。
  - `count_answers` で `malloc` を使い、数える前に `for` で全部の要素に 0 を入れる。
  - `answers` を、設問ごとに確保して解放する。
  - `counts` を `main` で確保して、`count_answers` に渡して書き込ませる。

## よくある間違い

次の例のうち、最初の 4 つは、模範解答の一部だけを、挙げたとおりに変えた場合です。最後の 1 つは、初期コードのままの場合です。結果は、どれも問題の「例」の入力で動かしたものです。「実行」の結果は、環境や実行のたびに変わることがあります。

### `calloc` の代わりに `malloc` を使い、0 を入れない

`count_answers` で、次のように確保した場合です。

```c
int *counts = malloc(choices * sizeof(int));
```

警告は出ず、「実行」では正しい出力になりました。「提出」では不正解で、人数が次のような値になります（抜粋）。

```
1 番: -1094795585 人
2 番: -1094795583 人
3 番: -1094795585 人
```

`malloc` した領域の中身は、決まっていません。メモリの検査は、確保した領域を 0 でない値で埋めてから渡すので、この誤りが表に出ます。

### `free(counts);` を書かない

警告は出ず、「実行」の出力も正しくなります。「提出」では、メモリの検査が「メモリリーク」を報告します。

```
解放されていない領域が 2 件あります（合計 20 バイト）。
```

設問ごとに確保した領域が、解放されないまま残っています。

### `sizeof(int)` を掛け忘れる

`malloc(people * sizeof(int))` を、`malloc(people)` と書いた場合です。確保されるのは 5 バイトで、`int` を 5 個入れる大きさ（この環境では 20 バイト）には足りません。

警告は出ません。「実行」は、ある 1 回では、設問 1 が次のようになりました。

```
設問 1
1 番: 2 人
2 番: 2 人
3 番: 1 人
多数派: 1
```

「提出」では、メモリの検査が「範囲外アクセス（main.c:23）」を報告します（抜粋）。23 行目は、回答を `scanf` で読み込むところです。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:23 in main
```

### `free(answers);` を、繰り返しの中に書く

繰り返しの後の `free(answers);` を、繰り返しの中の `free(counts);` の後に移した場合です。警告は出ません。2 問目の回答を、解放した領域に書き込みます。

「実行」は、ある 1 回では、設問 1 の結果を出力した後に、次の知らせを出して終わりました。

```
シグナル SIGBUS で終了しました（不正なアドレスへのアクセス）
```

「提出」では、メモリの検査が「解放後の使用（main.c:23）」を報告します（抜粋）。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:23 in main
```

### `counts` を、ローカル変数の配列のまま返す

初期コードの `count_answers` は、ローカル変数の配列 `counts` を返しています。コンパイラは、次の警告を出します（抜粋）。

```
main.c:46:12: warning: address of stack memory associated with local variable 'counts' returned [-Wreturn-stack-address]
```

「実行」では、人数が壊れた値になります。ある 1 回では、設問 1 の 1 番が `-43630208 人` でした。`counts` は `count_answers` から戻った時点で消えていて、その場所は、次の呼び出しに使い回されるからです。「提出」では、メモリの検査が「戻った関数のローカル変数の使用（main.c:32）」を報告します（抜粋）。32 行目は、人数を出力するところです。

```
SUMMARY: AddressSanitizer: stack-use-after-return main.c:32 in main
```
