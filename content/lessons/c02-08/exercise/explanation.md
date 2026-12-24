## 考え方

1. **味の名前は、中身で比べる**: 同じ味かどうかは、アドレスではなく、文字の並びで決まります。`strcmp` で比べます。
2. **新しい味の名前は、複製して残す**: 読み込み先の `word` は、次の味を読むと書き換わります。味ごとに、ヒープの領域を確保して、名前を写します。
3. **札の大きさを、先に計算する**: 名前の文字数の合計に、間の `+` の数と、終端の `'\0'` の分の 1 を足します。
4. **空の文字列にしてから、つなぐ**: 確保した領域を空の文字列にして、名前と `+` を `strcat` で順につなぎます。
5. **使い終わったら、解放する**: 札の領域と、味ごとの名前の領域を解放します。

## 模範解答

```c
// アイスの味を 1 個ずつ読み、味ごとの個数と、味の名前をつないだ札を出力する
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 味 1 種類分の注文
typedef struct {
    char *flavor; // 味の名前
    int count;    // 個数
} Scoop;

int find_scoop(const Scoop *scoops, int kinds, const char *flavor);
char *make_label(const Scoop *scoops, int kinds);
void free_scoops(Scoop *scoops, int kinds);

int main(void) {
    Scoop scoops[10];   // 味は 10 種類まで
    int kinds = 0;      // いま入っている味の種類の数
    char word[21] = ""; // 読んだ味の名前
    while (scanf("%20s", word) == 1) {
        int index = find_scoop(scoops, kinds, word);
        if (index >= 0) {
            scoops[index].count++;
        } else {
            char *flavor = malloc(strlen(word) + 1);
            if (flavor == NULL) {
                printf("メモリを確保できません\n");
                free_scoops(scoops, kinds);
                return 1;
            }
            strcpy(flavor, word); // word は次の味で書き換わるので、中身を写しておく
            scoops[kinds].flavor = flavor;
            scoops[kinds].count = 1;
            kinds++;
        }
    }

    for (int i = 0; i < kinds; i++) {
        printf("%s %d 個\n", scoops[i].flavor, scoops[i].count);
    }
    char *label = make_label(scoops, kinds);
    if (label == NULL) {
        printf("メモリを確保できません\n");
        free_scoops(scoops, kinds);
        return 1;
    }
    printf("札: %s (%zu 文字)\n", label, strlen(label));
    free(label);
    free_scoops(scoops, kinds);
    return 0;
}

// 名前が flavor の味を探して、その添字を返す。無ければ -1 を返す
int find_scoop(const Scoop *scoops, int kinds, const char *flavor) {
    for (int i = 0; i < kinds; i++) {
        if (strcmp(scoops[i].flavor, flavor) == 0) {
            return i;
        }
    }
    return -1;
}

// 味の名前を + でつないだ文字列を、ヒープに作って返す。領域を確保できなければ NULL を返す
char *make_label(const Scoop *scoops, int kinds) {
    int size = 1; // 終端の '\0' の分
    for (int i = 0; i < kinds; i++) {
        size = size + strlen(scoops[i].flavor);
        if (i > 0) {
            size++; // 名前の間の + の分
        }
    }
    char *label = malloc(size);
    if (label == NULL) {
        return NULL;
    }
    strcpy(label, ""); // 空の文字列にしてから、後ろにつないでいく
    for (int i = 0; i < kinds; i++) {
        if (i > 0) {
            strcat(label, "+");
        }
        strcat(label, scoops[i].flavor);
    }
    return label;
}

// 先頭から kinds 種類の、味の名前の領域を解放する
void free_scoops(Scoop *scoops, int kinds) {
    for (int i = 0; i < kinds; i++) {
        free(scoops[i].flavor);
    }
}
```

## ポイント

- **残しておきたい文字列は、複製する**: `word` は 1 つの配列で、読むたびに中身が書き換わります。`flavor` に `word` のアドレスを入れても、名前は残りません。名前ごとに、`strlen(word) + 1` の大きさの領域を確保して、`strcpy` で写します。
- **中身を比べるのは `strcmp`**: `==` が比べるのは、アドレスです。`strcmp` は、中身が同じなら 0 を返すので、`== 0` と比べます。
- **初期コードの 2 つの誤りは、重なって働いていた**: どの味の `flavor` も `word` のアドレスなので、`==` がいつも真になり、全部が 1 つの味に数えられます。
- **文字列リテラルには、つなげない**: 初期コードの `make_label` は、`label` が指す文字列リテラル `""` に `strcat` していました。文字列リテラルは書き換えられないので、つないだ結果を入れる領域を、自分で確保します。
- **札の大きさは、自分で計算する**: 名前の文字数の合計に、間の `+` の数と、`'\0'` の分の 1 を足した数です。`mint+choco` なら、4 + 5 + 1 + 1 で 11 バイトです。`strcat` は、書き込み先の大きさを確かめません。
- **`strcat` の前に、空の文字列にする**: `strcat` は、書き込み先の終端の `'\0'` を探して、その場所から書き込みます。確保した直後の中身は決まっていないので、先に `strcpy(label, "");` で `'\0'` を入れます。
- **解放するのは、確保した領域**: 札と、味ごとの名前を解放します。`scoops` は `main` の配列なので、解放しません。
- **別の書き方**: 次のように書いても正解です。
  - 味の名前 1 つを複製する処理を、関数に分ける。
  - 札の大きさを、名前ごとに「文字数 + 1」を足して求める。`+` は名前より 1 つ少ないので、残りの 1 が `'\0'` の分になり、同じ大きさになる。
  - 札の 1 つ目の名前だけ `strcpy` で写し、2 つ目から `strcat` でつなぐ。
  - `strcpy(label, "");` の代わりに、`label[0] = '\0';` と書く。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えて、「例」の入力で動かした場合です。どれも、ビルドで警告は出ません。「実行」の結果は、環境や実行のたびに変わることがあります。行番号は、模範解答のものです。

### 名前を `==` で比べる

`find_scoop` の条件を、`scoops[i].flavor == flavor` と書いた場合です。味の名前を複製してあると、`flavor` に渡る `word` とはアドレスが違うので、同じ味が見つかりません。出力は次のようになり、「提出」では不正解になります。

```
mint 1 個
choco 1 個
mint 1 個
札: mint+choco+mint (15 文字)
```

### `strcmp` の `== 0` を書き忘れる

`if (strcmp(scoops[i].flavor, flavor))` と書いた場合です。`strcmp` は、中身が違うときに 0 以外を返すので、条件は「違う味」のときに真になります。出力は次のようになり、「提出」では不正解になります。

```
mint 2 個
mint 1 個
札: mint+mint (9 文字)
```

### 名前を写さず、アドレスを入れる

31 行目の `strcpy(flavor, word);` を、`flavor = word;` と書いた場合です。`flavor` に入るのはアドレスだけで、文字列は複製されません。どの味も `word` を指すので、全部が 1 つの味に数えられます。「実行」は、ある 1 回では、次の 2 行を出力した後に終わりました。

```
mint 3 個
札: mint (4 文字)
```

続けて、次の知らせが出ました（抜粋）。1 行目は `free` が出したエラーで、「`free` に渡したポインタは、確保した領域のものではない」という意味です。

```
main(3932,0x1fd38d9c0) malloc: *** error for object 0x16f195ee0: pointer being freed was not allocated
シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）
```

「提出」では、メモリの検査が「確保していない領域の解放（main.c:89）」を報告します（抜粋）。89 行目の `free` に渡った `word` は、`main` の配列で、`malloc` で確保した領域ではありません。

```
SUMMARY: AddressSanitizer: bad-free main.c:89 in free_scoops
```

### 名前の領域に、`'\0'` の分が足りない

`malloc(strlen(word))` と書くと、確保される領域が 1 バイト足りません。「実行」では正しく見えても、「提出」では「範囲外アクセス（main.c:31）」が報告されます（抜粋）。31 行目の `strcpy` が、終端の `'\0'` を領域の外に書き込んでいます。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:31 in main
```

### 札の大きさに、`+` の分を足し忘れる

69 行目の `size++;` を消して、空の行にした場合です。「例」の入力では、11 バイト要るところに、10 バイトしか確保されません。「実行」では正しく見えても、「提出」では「範囲外アクセス（main.c:81）」が報告されます（抜粋）。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:81 in make_label
```

### 空の文字列にせずに、`strcat` を呼ぶ

76 行目の `strcpy(label, "");` を消して、空の行にした場合です。「実行」では、ある 1 回では正しく見えました。確保した領域が、たまたま 0 だったためです。「提出」では、メモリの検査が「範囲外アクセス（main.c:81）」を報告します（抜粋）。`strcat` が、確保した領域の中に `'\0'` を見つけられず、領域の外に書き込んでいます。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:81 in make_label
```

### 解放し忘れる

`main` の終わりの `free(label);` を書かないと、出力は正しくても、「提出」では「メモリリーク」が報告されます。「例」の入力での報告は、次のとおりです。

```
解放されていない領域が 1 件あります（合計 11 バイト）。
```
