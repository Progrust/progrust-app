## 考え方

「例」の入力では、初期コードは「実行」でも「提出」でも正しく見えます。そこで、プログラムが用意している場所の数を書き出します。順位表は 5 組、名前は 12 文字、棒の `*` は 10 個です。そして、ちょうどその数のときと、それより 1 つ多いときを、入力にして試します。0 点の組や、記録が 1 件もない入力のような、小さいほうの境目も試します。

誤りは 6 か所です。

| 場所 | 誤り | 起きる入力 | 直し方 |
| --- | --- | --- | --- |
| `main` の `name` と `scanf` | `'\0'` の分が無く、読む文字数の上限も無い | 12 文字の名前 | `name[13]` にして、`%12s` で読む |
| `Entry` の `name` | `'\0'` の分が無い | 12 文字の名前 | `name[13]` にする |
| `find_place` | 入っている組の数で止まらない | 0 点の組、順位表がいっぱいのときに入らない組 | 引数に `count` を足して、`place < count` の間だけ調べる |
| `insert_entry` | 順位表がいっぱいのとき、`top[5]` へずらす | 順位表がいっぱいのときに入る組 | ずらす先を `top[4]` までにする |
| `main` の `insert_entry` の呼び出し | 上位 5 組に入らない組も渡す | 順位表がいっぱいのときに入らない組 | `place` が 5 なら、`continue` で飛ばす |
| `bar` | `'\0'` の分が無い | 100 点の組 | `bar[11]` にする |

## 模範解答

```c
// カラオケ大会の採点の記録を読み、上位 5 組の順位表と、出場した組の数を出力する
#include <stdio.h>
#include <string.h>

// 順位表の 1 組
typedef struct {
    char name[13]; // 組の名前（12 文字まで。最後の 1 つは '\0' の分）
    int score;     // 点数（0 から 100）
} Entry;

int find_place(const Entry *top, int count, int score);
void insert_entry(Entry *top, int count, int place, const char *name, int score);
void make_bar(char *bar, int score);

int main(void) {
    Entry top[5] = {{"", 0}}; // 点数の高い順に並べた上位の組
    int count = 0;            // top に入っている組の数
    int total = 0;            // 出場した組の数
    char name[13] = "";
    int score = 0;

    while (scanf("%12s %d", name, &score) == 2) {
        total++;
        int place = find_place(top, count, score);
        if (place == 5) {
            continue; // 上位 5 組に入らない
        }
        insert_entry(top, count, place, name, score);
        if (count < 5) {
            count++;
        }
    }

    for (int i = 0; i < count; i++) {
        char bar[11] = ""; // 10 点ごとに * を 1 つ並べた棒（最大で 10 個と '\0'）
        make_bar(bar, top[i].score);
        printf("%d 位: %s %d 点 [%s]\n", i + 1, top[i].name, top[i].score, bar);
    }
    printf("出場: %d 組\n", total);
    return 0;
}

// score の組が入る位置（0 から始まる添字）を返す。同じ点数なら、先に出場した組の後ろにする
int find_place(const Entry *top, int count, int score) {
    int place = 0;
    while (place < count && top[place].score >= score) { // 添字が範囲の中かを先に調べる
        place++;
    }
    return place;
}

// place より後ろの組を 1 つずつ後ろへずらして、place に新しい組を入れる
void insert_entry(Entry *top, int count, int place, const char *name, int score) {
    int last = count; // 最後の組をずらす先
    if (last == 5) {
        last = 4; // いっぱいなら、5 位の組は順位表から外れる
    }
    for (int i = last; i > place; i--) {
        top[i] = top[i - 1];
    }
    top[place].score = score;
    strcpy(top[place].name, name);
}

// 10 点ごとに * を 1 つ並べた文字列を、bar に書き込む
void make_bar(char *bar, int score) {
    int length = score / 10;
    for (int i = 0; i < length; i++) {
        bar[i] = '*';
    }
    bar[length] = '\0';
}
```

## ポイント

- **どれも、範囲を確かめない読み書き**: 6 つの誤りは、用意した場所の数や、入っている組の数を確かめずに読み書きしています。多くは、ちょうど 1 つ分だけ外に出ます。`find_place` は組の数で止まらないので、条件が成り立つ間は、範囲の外まで読み続けます。
- **`'\0'` の分**: `scanf` で文字を読む配列、`strcpy` で写す先、自分で作る文字列のどれにも、`'\0'` の 1 バイトが要ります。名前が 12 文字までなら、配列は 13 にします。`%12s` の 12 は、`'\0'` を含まない文字数です。
- **条件を並べる順番**: `&&` は左から順に調べ、左が偽なら右を調べません。そのため、添字が範囲の中かを調べる `place < count` を左に書きます。
- **構造体の中のはみ出し**: `Entry` の `name` が 12 のままだと、12 文字の名前を写すときの `'\0'` が、すぐ後ろのメンバーの `score` に届きます。この環境では、86 点が 0 点に変わりました。構造体の中でのはみ出しは、今回のメモリの検査では報告されませんでした。報告が無くても、出力がおかしければ、隣の値が書き換わっていないかを疑います。
- **空きの場所と 0 点の組**: 0 で初期化した空きの場所は、0 点の組と区別できません。そのため、`place` は 5 ではなく `count` と比べます。
- **「実行」で正しく見える誤り**: 100 点の組がいる入力で初期コードを「実行」すると、ある 1 回では正しい順位表が出力されました。同じ入力を「提出」すると、「範囲外アクセス（main.c:70）」が報告されます。
- **別の書き方**: `top` を `Entry top[6]` にして、6 番目を、順位表から外れる組の置き場にすることもできます。この場合は、`insert_entry` でずらす先を調整する処理と、`main` の `place == 5` の `continue` が要りません。`find_place` の `place < count` は、この書き方でも要ります。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えて動かした場合です。行番号は、挙げたとおりに変えた後のコードのものです。どれも、ビルドの警告は出ません。「実行」の結果は、環境や実行のたびに変わることがあります。

### 構造体の `name` を 12 のままにする

`Entry` の `name[13]` を `name[12]` にした場合です。「12 文字の名前」の入力の「実行」は、ある 1 回では「シグナル SIGTRAP で終了しました」になりました。「提出」では、メモリの検査の報告は出ませんが、次の出力になり、不正解です。

```
1 位: sora 88 点 [********]
2 位: kintaro_band 0 点 []
3 位: kaede 72 点 [*******]
出場: 3 組
```

### 配列は大きくせず、`scanf` に上限だけを付ける

`main` の `name` を `name[12]` にして、`%11s` で読んだ場合です。はみ出しはなくなり、メモリの検査の報告も出ません。しかし、「12 文字の名前」の入力では、次の出力になり、不正解です。

```
1 位: kaede 72 点 [*******]
出場: 1 組
```

`kintaro_band` は 11 文字で切れて、`kintaro_ban` まで読まれます。残った `d` は点数として読めないので、`scanf` の戻り値が 2 にならず、繰り返しが終わります。

### 条件の順番を逆にする

`find_place` の条件を `top[place].score >= score && place < count` にした場合です。「7 組が出場する」の入力の「実行」は、ある 1 回では正しい順位表が出力されました。「提出」では「範囲外アクセス（main.c:46）」が報告され、報告には `READ of size 4`（4 バイトの読み取り）が出ます。`place` が 5 になったとき、`place < count` を調べる前に、`top[5]` を読むからです。

### `place < 5` と比べる

`find_place` の引数 `count` を消して、条件を `place < 5 && top[place].score >= score` にした場合です。範囲の外には出ないので、メモリの検査の報告は出ません。しかし、「同じ点数と 0 点」の入力では、次の出力になり、不正解です。

```
1 位: sora 80 点 [********]
2 位: kaede 80 点 [********]
3 位: ayame 80 点 [********]
4 位: himawari 80 点 [********]
出場: 7 組
```

0 点の `momiji` は、空きの場所（0 点）より後ろと判断されて、`place` が 5 になり、順位表に入りません。

### 上位 5 組に入らない組を飛ばさない

`main` の `if (place == 5)` と `continue` を消した場合です。「7 組が出場する」の入力の「実行」では、ある 1 回では、正しい順位表が出力された後に「シグナル SIGABRT で終了しました」になりました。「提出」では「範囲外アクセス（main.c:58）」が報告されます。入らない組では `place` が 5 になり、`insert_entry` が `top[5]` に書き込むからです。
