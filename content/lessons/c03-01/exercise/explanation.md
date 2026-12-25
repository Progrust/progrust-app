## 考え方

誤りは、手がかりのあるものから順に直します。

1. **警告を直す**: ビルドの警告が、`missing` の初期化忘れを教えてくれます。数を数える変数は、0 で始めます。
2. **「提出」の出力を、期待する出力と比べる**: 「例」の入力で、発電量が負の大きな値になります。`malloc` で確保した直後の値は決まっていないので、足し込む前に、すべての風車に値を入れます。発電量は 0 で始め、最後の報告の時刻は -1 で始めます。0 は「0 時の報告」の意味になるからです。
3. **報告された行を読む**: 合計が大きい入力では、「未定義動作」が報告されます。合計が `int` で表せる範囲を超えて、あふれるからです。`long` で計算します。
4. **残りは、最初の値がどこで入るかをたどる**: 警告も報告も出ない誤りは、変数と領域を 1 つずつ見て、「どこで最初の値が入るか」をたどります。`find_target` の `target` は、どこでも値を入れないまま、比べるのに使っています。

4 つ目の `target` は、0 を入れるだけでは直りません。どの発電量も 0 より小さくないので、何も選ばれないからです。`number` が 0 の間は「まだ 1 台も選んでいない」という意味にして、最初に報告のあった風車を必ず選びます。

## 模範解答

```c
// 風車ごとの発電量と、合計、点検する風車、報告のない風車の台数を出力する
#include <stdio.h>
#include <stdlib.h>

// 風車 1 台の 1 日の記録
typedef struct {
    int energy;    // 発電量（Wh）
    int last_hour; // 最後の報告の時刻（0 から 23）。報告が 1 回もなければ -1
} Turbine;

// 点検する風車
typedef struct {
    int number; // 風車の番号。点検する風車がなければ 0
    int energy; // その風車の発電量（Wh）
} Target;

long total_energy(const Turbine *turbines, int count);
Target find_target(const Turbine *turbines, int count);

int main(void) {
    int count = 0; // 風車の台数
    scanf("%d", &count);

    Turbine *turbines = malloc(count * sizeof(Turbine));
    if (turbines == NULL) {
        printf("メモリを確保できません\n");
        return 1;
    }
    for (int i = 0; i < count; i++) {
        turbines[i].energy = 0;
        turbines[i].last_hour = -1; // 0 時の報告と区別する
    }

    int number = 0; // 報告した風車の番号
    int hour = 0;   // 報告の時刻
    int energy = 0; // 前の報告からの発電量
    while (scanf("%d %d %d", &number, &hour, &energy) == 3) {
        turbines[number - 1].energy += energy;
        turbines[number - 1].last_hour = hour;
    }

    int missing = 0; // 報告が 1 回もない風車の台数
    for (int i = 0; i < count; i++) {
        if (turbines[i].last_hour == -1) {
            printf("%d 番: 報告なし\n", i + 1);
            missing++;
        } else {
            printf("%d 番: %d Wh（%d 時まで）\n", i + 1, turbines[i].energy, turbines[i].last_hour);
        }
    }

    printf("合計: %ld Wh\n", total_energy(turbines, count));

    Target target = find_target(turbines, count);
    if (target.number == 0) {
        printf("点検: なし\n");
    } else {
        printf("点検: %d 番（%d Wh）\n", target.number, target.energy);
    }

    printf("報告なし: %d 台\n", missing);
    free(turbines);
    return 0;
}

// 全部の風車の発電量の合計を返す
long total_energy(const Turbine *turbines, int count) {
    long total = 0; // int では、合計があふれることがある
    for (int i = 0; i < count; i++) {
        total += turbines[i].energy;
    }
    return total;
}

// 報告のあった風車のうち、発電量がいちばん少ないものを返す。同じ発電量なら、番号の小さいほうを返す
Target find_target(const Turbine *turbines, int count) {
    Target target = {0, 0}; // number が 0 の間は、まだ 1 台も選んでいない
    for (int i = 0; i < count; i++) {
        if (turbines[i].last_hour == -1) {
            continue;
        }
        if (target.number == 0 || turbines[i].energy < target.energy) {
            target.number = i + 1;
            target.energy = turbines[i].energy;
        }
    }
    return target;
}
```

## ポイント

- **「実行」の結果は当てにならない**: 決まっていない値を使うのは未定義動作なので、正しく見える出力になることもあります。初期コードは `turbines` に値を入れていませんが、ある 1 回の「実行」では、「例」の風車の行が正しく見えました。「提出」では `1 番: -1063595586 Wh（18 時まで）` のような値になりました。
- **警告が出るのは一部だけ**: 決まっていない値を使う 3 つの誤りのうち、警告が出たのは `missing` だけです。構造体のメンバー（`target`）にも、ヒープの要素（`turbines`）にも、警告は出ませんでした。
- **メモリの検査が見つけるのも一部だけ**: 4 つの誤りのうち、検査がそのまま見つけるのは、合計のあふれだけです。それも、合計が `int` の範囲を超える入力で動かしたときだけです。`turbines` と `target` の値を使ったことは、検査は報告しません。
- **報告された行が、原因とは限らない**: `turbines` に値を入れていないと、埋められた値の合計があふれることがあります。風車が 4 台の 2 件目のテストケースの入力で初期コードを動かすと、ある 1 回では「未定義動作（main.c:73）」が報告されました。73 行目は合計の足し算ですが、原因は、`malloc` の後で値を入れていないことです。
- **`target` の値は、たまたま決まる**: 初期コードの「実行」は、ある 1 回では `点検: 41322032 番（1 Wh）` を出力しました。ほかの 3 つを直して「提出」すると、`点検: なし` になりました。同じコードでも、結果が変わります。
- **最初の値は、0 とは限らない**: 最後の報告の時刻は、0 が「0 時」なので、-1 で始めます。いちばん少ないものを探すときは、「まだ選んでいない」ことを区別できる値を用意します。
- **型を変える場所**: 合計を `long` にするときは、`total` の型だけでなく、戻り値の型、プロトタイプ宣言、`printf` の書式（`%ld`）も合わせます。どれが欠けても直りません。
- **別の書き方**: 次のように書いても正解です。
  - `calloc` で確保したうえで、`last_hour` にだけ -1 を入れる。
  - `target` を `{0, 500000001}` のように、制約の上限より大きい発電量で始める。この場合は、比べる条件を `turbines[i].last_hour != -1 && turbines[i].energy < target.energy` のままにできます。
  - 最初に報告のあった風車を先に探し、その番号と発電量の両方を `target` に入れてから、残りを比べる。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えて動かした場合です。行番号は、挙げたとおりに変えた後のコードのものです。「実行」の結果は、環境や実行のたびに変わることがあります。

### `calloc` に替えるだけで、-1 を入れない

`malloc` を `calloc(count, sizeof(Turbine))` に替え、値を入れる `for` の繰り返しを消した場合です。警告も報告も出ません。`calloc` は全部を 0 にするので、報告のない風車と、0 時の報告がある風車を区別できません。2 件目のテストケース「報告のない風車がある」では、次のようになり、不正解です。

```
1 番: 0 Wh（0 時まで）
2 番: 15500000 Wh（9 時まで）
3 番: 2600000 Wh（0 時まで）
4 番: 40000000 Wh（23 時まで）
合計: 58100000 Wh
点検: 1 番（0 Wh）
報告なし: 0 台
```

### `target` に 0 を入れるだけで、条件を変えない

比べる条件から `target.number == 0 ||` を消した場合です。`Target target = {0, 0};` で始めると、どの発電量も 0 より小さくないので、何も選ばれません。警告も報告も出ず、「例」で `点検: なし` になります。

### `target` を 1 番の発電量で始める

`Target target = {0, turbines[0].energy};` にして、条件から `target.number == 0 ||` を消した場合です。警告も報告も出ず、「例」では正しく見えます。しかし、2 件目と 4 件目のテストケースでは `点検: なし` になります。1 番に報告が無いと、発電量は 0 のままで、それより少ない風車がありません。1 番がいちばん少ないときも、それより少ない風車がないので、何も選ばれないからです。

### `total` だけを `long` にする

`total` は `long` のまま、戻り値の型（プロトタイプ宣言と定義）を `int` に、`printf` の書式を `%d` にした場合です。警告も報告も出ません。4 件目のテストケース「合計が大きい」では、次のようになり、不正解です。

```
合計: 372032704 Wh
```

`long` の値を `int` で返すと、この clang では、`int` の範囲の中の別の値に変わります（C1-4「演算と printf の書式」）。これはあふれとは違い、未定義動作ではないので、検査は報告しません。

### 合計を `int` のままにする

`total`、戻り値の型、プロトタイプ宣言を `int` に、書式を `%d` にした場合です。`unsigned int` に替えても、4 件目のテストケースの合計はその最大値（4294967295）より大きいので、正解になりません。4 件目のテストケースの入力では、「実行」は、ある 1 回では `合計: 372032704 Wh` を出力しました。正の値なので、あふれに気づきにくいです。「提出」では「未定義動作（main.c:70）」が報告されます。

```
main.c:70:15: runtime error: signed integer overflow: 1827700000 + 489200000 cannot be represented in type 'int'
```

### `missing` の警告を直さない

`int missing = 0;` を `int missing;` にした場合です。ビルドで次の警告が出ます。

```
main.c:46:13: warning: variable 'missing' is uninitialized when used here [-Wuninitialized]
```

2 件目のテストケースの入力の「実行」は、ある 1 回では `報告なし: 2 台` でした（正しくは 1 台）。もっともらしい値なので、出力だけでは気づきにくいです。
