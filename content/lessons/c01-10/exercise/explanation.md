## 考え方

次の順に組み立てます。

1. **記録の値の読み方**: 値が `0` ならファウルを 1 増やし、それ以外ならその値を得点に足します。ファウルがすでに 5 回の選手は退場しているので、何も変えません。
2. **構造体にメンバーを足す**: ファウルの回数は、選手ごとに違う値です。`Player` に `int fouls;` を足して、名前や得点と一緒にまとめます。配列の初期化の値も、`{"Aoki", 0, 0}` のように 1 つ増やします。
3. **記録を配列に残す**: 出力するのは、配列 `players` の中の値です。初期コードには、コピーだけを変えている誤りが 2 つあります。
   - `while` の中の `Player player = players[number - 1];` は、配列の要素を変数にコピーしています。そのコピーを変えても、配列は変わりません。
   - `add_record` の引数 `player` は、渡した構造体のコピーです。関数の中で変えても、呼び出し元の構造体は変わりません。

   そこで、`add_record` が変えた構造体を戻り値で返し、呼び出し元が `players[number - 1]` に代入します。2 つの誤りは、片方だけを直しても記録が残りません。
4. **1 人の記録を出力する**: `print_player` は、番号と構造体を受け取り、退場したかどうかで出力の形を変えます。これを 1 番から順に 4 回呼びます。
5. **最多得点の選手を選ぶ**: 記録をすべて読んだ後で、`players[0]` を `top` にコピーします。残りの選手を順に比べて、得点が `top` より多いときだけ、`top` に代入し直します。同じ得点では代入しないので、番号の小さい選手が残ります。

## 模範解答

```c
// バスケットボールの試合の、選手ごとの記録と、最多得点の選手を出力する
#include <stdio.h>

// 選手 1 人の記録
typedef struct {
    char name[16]; // 名前
    int points;    // 得点
    int fouls;     // ファウルの回数
} Player;

// 選手に記録を 1 つ加えた結果を返す。value は、0 ならファウル、1〜3 なら得点を表す
Player add_record(Player player, int value) {
    if (player.fouls == 5) {
        return player; // 退場した後の記録は数えない
    }
    if (value == 0) {
        player.fouls = player.fouls + 1;
    } else {
        player.points = player.points + value;
    }
    return player;
}

// 選手 1 人の記録を 1 行出力する
void print_player(int number, Player player) {
    if (player.fouls == 5) {
        printf("%d 番 %s: %d 点 (退場)\n", number, player.name, player.points);
    } else {
        printf("%d 番 %s: %d 点 (ファウル %d 回)\n",
               number, player.name, player.points, player.fouls);
    }
}

int main(void) {
    Player players[4] = {
        {"Aoki", 0, 0},
        {"Ito", 0, 0},
        {"Sato", 0, 0},
        {"Mori", 0, 0},
    };
    int number = 0; // 読んだ選手の番号
    int value = 0;  // 読んだ記録

    while (scanf("%d %d", &number, &value) == 2) {
        players[number - 1] = add_record(players[number - 1], value);
    }

    for (int i = 0; i < 4; i++) {
        print_player(i + 1, players[i]);
    }

    Player top = players[0]; // ここまで見た中で、得点が最も多い選手
    for (int i = 1; i < 4; i++) {
        if (players[i].points > top.points) {
            top = players[i];
        }
    }
    printf("最多得点: %s (%d 点)\n", top.name, top.points);
    return 0;
}
```

## ポイント

- **引数はコピー**: `add_record` の `player` は、渡した構造体のコピーです。関数の中で変えた結果は戻り値で返し、呼び出し元が代入して初めて、配列に残ります。
- **要素を変数に入れてもコピー**: `Player player = players[number - 1];` は、要素のメンバーをまるごとコピーします。配列の要素を変えるには、`players[number - 1]` に代入します。Python や JavaScript では、リストや配列から取り出したオブジェクトを変えると元にも反映されるので、間違えやすいところです。
- **メンバーになっている配列も一緒にコピーされる**: `top = players[i];` では、得点やファウルの回数だけでなく、`char` の配列の `name` もコピーされます。
- **読むだけならコピーで足りる**: `print_player` は構造体を変えないので、コピーを受け取っても困りません。コピーを避ける方法は、C2-6「構造体とポインタ」で学びます。
- **別の書き方**: 次のように書いても正解です。
  - 関数を使わずに、`main` で `players[number - 1].points` などのメンバーを直接変える。
  - 要素を変数 `player` に入れたまま、`players[number - 1] = add_record(player, value);` で戻す。
  - 最多得点の選手を、構造体のコピーではなく、添字で覚えておく。

## よくある間違い

次の例は、模範解答の一部だけを、挙げたとおりに変えた場合です。

### 戻り値を配列に戻さない

`while` の中を、次のように書いた場合です。

```c
        Player player = players[number - 1];
        player = add_record(player, value);
```

戻り値を受け取った `player` は、配列の要素とは別の変数です。警告もメモリの検査の報告も出ませんが、配列は初期化のときのままです。問題の「例」の 1 つ目の入力では、次の出力になります。

```
1 番 Aoki: 0 点 (ファウル 0 回)
2 番 Ito: 0 点 (ファウル 0 回)
3 番 Sato: 0 点 (ファウル 0 回)
4 番 Mori: 0 点 (ファウル 0 回)
最多得点: Aoki (0 点)
```

### 戻り値を使わない

```c
        add_record(players[number - 1], value);
```

要素を直接渡しても、渡るのはコピーです。返した構造体を代入していないので、上と同じ出力になります。警告も出ません。

### 記録を読む前に `top` を用意する

`Player top = players[0];` を、`while` より前に書いた場合です。次の入力では、

```
4 2
2 1
1 3
2 2
4 2
1 1
```

次の出力になります。正しい最多得点は、Aoki の 4 点です。

```
1 番 Aoki: 4 点 (ファウル 0 回)
2 番 Ito: 3 点 (ファウル 0 回)
3 番 Sato: 0 点 (ファウル 0 回)
4 番 Mori: 4 点 (ファウル 0 回)
最多得点: Mori (4 点)
```

`top` は、読む前の `players[0]`（0 点）のコピーです。その後で `players[0]` が変わっても、`top` は変わりません。`for` は添字 1 から比べるので、Aoki の 4 点は一度も比べられません。警告は出ません。

### 配列の初期化の値を足さない

`Player` に `fouls` を足して、配列の初期化を `{"Aoki", 0}` のような 2 つの値のままにした場合です。次の警告が、4 つの要素に 1 つずつ出ます（該当する行を示す表示などは省いています）。

```
main.c:36:19: warning: missing field 'fouls' initializer [-Wmissing-field-initializers]
main.c:37:18: warning: missing field 'fouls' initializer [-Wmissing-field-initializers]
main.c:38:19: warning: missing field 'fouls' initializer [-Wmissing-field-initializers]
main.c:39:19: warning: missing field 'fouls' initializer [-Wmissing-field-initializers]
```

値が足りないメンバーは 0 で初期化されるので、出力は正しくなります。`{"Aoki", 0, 0}` のように 3 つ書けば、警告は消えます。

### `top` の名前を `=` で代入する

`top = players[i];` を、メンバーごとの代入にした場合です。

```c
            top.name = players[i].name;
            top.points = players[i].points;
```

次のコンパイルエラーになります。

```
main.c:55:22: error: array type 'char[16]' is not assignable
```

配列は、`=` で代入できません。構造体をまるごと代入する `top = players[i];` なら、メンバーになっている配列の `name` もコピーされます。
