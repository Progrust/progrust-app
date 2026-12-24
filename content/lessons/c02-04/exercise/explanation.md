## 考え方

1. **再帰を止める条件を足す**: 初期コードの `write_number` は、どの値を渡しても自分自身を呼び出すので、1 回も戻りません。呼び出すたびにスタックフレームが積まれ、スタックを使い切ります。`value` が 10 より小さいときは、それより上の桁が無いので、呼び出す必要がありません。`value >= 10` のときだけ呼び出すようにします。0 のときも、`0` の 1 文字が書き込まれます。
2. **書き込む場所を、呼び出し元が用意する**: `number_text` の配列 `text` は、`number_text` のスタックフレームにあります。関数から戻ると消えるので、返したアドレスはダングリングポインタです。そこで、まだ消えない `main` で配列を用意し、そのアドレスを渡して書き込ませます。先月と今月の文字列は `print_counts` で同時に使うので、場所は 2 つ必要です。
3. **3 桁ごとの `,` を入れる**: `,` の位置は下の桁から数えて決まりますが、書き込むのは上の桁からです。そこで、引数 `place` で、「`value` の後ろに、桁がいくつ続くか」を内側の呼び出しに伝えます。`place` が 0 より大きい 3 の倍数なら、数字の後に `,` を書き込みます。たとえば 12345 では、`2` を書き込むとき、後ろに `345` の 3 桁が続くので、`12,345` になります。

## 模範解答

```c
// 曲ごとの再生回数と、その合計を、3 桁ごとに , で区切って出力する
#include <stdio.h>
#include <string.h>

void number_text(char *text, int value);
int write_number(char *to, int value, int place);
char digit_char(int digit);
void print_counts(const char *last, const char *now);

int main(void) {
    char last_text[12] = ""; // 先月の再生回数の文字列（999,999,999 と '\0' が入る大きさ）
    char now_text[12] = "";  // 今月の再生回数の文字列
    int last_total = 0;      // 先月の合計
    int now_total = 0;       // 今月の合計

    int number = 0; // 何曲目か
    int last = 0;   // 先月の再生回数
    int now = 0;    // 今月の再生回数
    while (scanf("%d %d", &last, &now) == 2) {
        number++;
        last_total = last_total + last;
        now_total = now_total + now;

        number_text(last_text, last);
        number_text(now_text, now);
        printf("%d 曲目: ", number);
        print_counts(last_text, now_text);
    }

    number_text(last_text, last_total);
    number_text(now_text, now_total);
    printf("合計: ");
    print_counts(last_text, now_text);
    return 0;
}

// value を、3 桁ごとに , で区切った文字列にして、text に書き込む
// text には、char が 12 個以上入る場所を渡す
void number_text(char *text, int value) {
    int length = write_number(text, value, 0);
    text[length] = '\0';
}

// value を、3 桁ごとに , で区切って to から順に書き込み、書き込んだ文字数を返す
// place は、value の後ろに続く桁の数
int write_number(char *to, int value, int place) {
    int count = 0; // これまでに書き込んだ文字数
    if (value >= 10) {
        count = write_number(to, value / 10, place + 1); // 上の桁を、先に書き込む
    }
    to[count] = digit_char(value % 10);
    count++;
    if (place > 0 && place % 3 == 0) {
        to[count] = ',';
        count++;
    }
    return count;
}

// 0〜9 の整数 digit を、文字の '0'〜'9' に変えて返す
char digit_char(int digit) {
    return '0' + digit; // '0' から '9' までの文字の値は、1 ずつ増える
}

// 先月と今月の再生回数を、右にそろえて出力する
void print_counts(const char *last, const char *now) {
    printf("先月 ");
    for (int i = strlen(last); i < 11; i++) {
        printf(" ");
    }
    printf("%s 回, 今月 ", last);
    for (int i = strlen(now); i < 11; i++) {
        printf(" ");
    }
    printf("%s 回\n", now);
}
```

## ポイント

- **呼び出しごとに、別の変数がある**: `write_number` の `value`・`place`・`count` は、呼び出しのスタックフレームごとに別々です。内側の呼び出しから戻った後も、自分の `value` と `place` は残っているので、続きで自分の桁を書き込めます。そのため、`value % 10` で下の桁から求まる数を、上の桁から順に書き込めます。
- **再帰の深さは、桁数と同じ**: この問題の回数は 999,999,999 以下なので、`write_number` のスタックフレームが積まれるのは最大 9 段です。スタックを使い切る心配はありません。
- **書き込む先は、`main` のスタックフレームにある**: `number_text` が書き込む `last_text` と `now_text` は、`main` の配列です。`number_text` や `write_number` から戻っても消えず、`main` が終わるまで残ります。
- **同時に使う数だけ、場所を用意する**: `print_counts` は、2 つの文字列を一緒に受け取ります。場所が 1 つしかないと、後に書き込んだ文字列で上書きされます。
- **場所の大きさは、文字数に 1 を足す**: いちばん長い `999,999,999` は 11 文字です。終端の `'\0'` の分を足して、12 にします。
- **別の書き方**: 次のように書いても正解です。
  - `write_number` に `place` を足さずに、`value / 1000` を渡して再帰し、下の 3 桁をまとめて書き込む。上の桁があるときは、3 桁の前に `,` を書き込み、途中の 0 も省かずに書きます。
  - 止まる条件を、「`value < 10` なら、1 文字（必要なら `,` も）を書き込んで戻る」という形にする。
  - `last_text` と `now_text` を、繰り返しの中と、合計を出力する所で、それぞれ宣言する。
  - `number_text` に、場所の大きさも引数で渡す。

## よくある間違い

次の例は、模範解答の一部だけを、挙げたとおりに変えた場合です（2 つ目は、初期コードのままの場合です）。断りがなければ、出力は、問題の「例」の 1 つ目の入力で動かした結果です。

### `number_text` が、ローカル変数の配列を返したままにする

再帰を止める条件と `,` の処理を書いても、`number_text` が、初期コードのようにローカル変数の配列 `text` を返す形（`main` の呼び出しも、初期コードの形）の場合です。コンパイラは、次の警告を出します（抜粋）。

```
main.c:40:12: warning: address of stack memory associated with local variable 'text' returned [-Wreturn-stack-address]
```

「実行」は異常終了しませんが、数が正しく出ません。ある 1 回の実行では、3 行とも、先月の数の代わりに壊れた文字が出て、今月の数は何も出ませんでした。`text` は `number_text` から戻った時点で消えていて、その場所は、次の呼び出しに使い回されるからです。「提出」では、メモリの検査が「戻った関数のローカル変数の使用（main.c:67）」を報告します（抜粋）。67 行目は、`print_counts` が文字列を読むところです。

```
SUMMARY: AddressSanitizer: stack-use-after-return main.c:67 in print_counts
```

### 再帰を止める条件を書かない

初期コードのままの場合です。コンパイラは、次の警告を出します（抜粋）。

```
main.c:49:39: warning: all paths through this function will call itself [-Winfinite-recursion]
```

`value` が 0 になっても、`0 / 10` は 0 なので、`write_number(to, 0)` を呼び出し続けます。「実行」は、次の知らせを出して終わります。

```
シグナル SIGSEGV で終了しました（不正なメモリアクセス）
```

「提出」では、メモリの検査が「スタックのあふれ（main.c:49）」を報告します（抜粋。行の番号は、実行のたびに 50 になることもあります）。

```
SUMMARY: AddressSanitizer: stack-overflow main.c:49 in write_number
```

### `value` が 0 になったら、何も書かずに戻る

止まる条件を `value == 0` にして、次のように書いた場合です。

```c
if (value == 0) {
    return 0;
}
int count = write_number(to, value / 10, place + 1);
```

再帰は止まりますが、回数が 0 のときに、`0` が 1 文字も書き込まれません。「例」の 1 つ目の入力では正しい出力になり、入力が空のときは、次の出力になります。警告は出ず、メモリの誤りも報告されません。

```
合計: 先月             回, 今月             回
```

### 場所を 1 つだけ用意して、両方に使う

`main` で配列を 1 つだけ用意して、先月にも今月にも渡した場合です。今月の文字列が、先月の文字列を上書きするので、先月の欄にも今月の値が出ます。警告は出ず、メモリの誤りも報告されません。

```
1 曲目: 先月      12,345 回, 今月      12,345 回
2 曲目: 先月          60 回, 今月          60 回
合計: 先月      12,405 回, 今月      12,405 回
```

### 書き込んだ文字数で、`,` の位置を決める

`place` を使わずに、書き込んだ数字が 3 つになるごとに `,` を入れた場合です。書き込むのは上の桁からなので、区切る位置が、上の桁から 3 桁ごとになります。3 桁の `805` のように、正しく見える回数もあります。

```
1 曲目: 先月       987,0 回, 今月      123,45 回
2 曲目: 先月         805 回, 今月          60 回
合計: 先月      106,75 回, 今月      124,05 回
```
