## 考え方

`realloc` が成功すると、前の領域を指すポインタは、領域が移っても移らなくても、すべて無効になります。そこで、このプログラムで、`realloc` の後に使われる可能性のある、配列の中を指すポインタを、すべて挙げます。

- `tabs`: `grow` が、`realloc` の戻り値を入れ直しています。
- `current`: 表示中のタブを指しています。
- すべてのタブの `opener`: 開いた元のタブを指しています。
- `open_tab` の引数 `title`: 操作 `2` では、表示中のタブの題名を指しています。

`tabs` 以外の 3 つは、入れ直されないまま使われます。

| 誤り | 起きること | 直し方 |
| --- | --- | --- |
| 表示中のタブを、ポインタ `current` で覚えている | 広がった後の `browser->current->opened++` が、解放された領域を読み書きする。「開いた数」が増えず、表示中のタブの題名も空になる | 何番目かを表す添字で覚える。タブが 1 つも無いときは -1 にする |
| 開いた元のタブを、ポインタ `opener` で覚えている | 広がった後の出力で、「元」の題名が空になる | 添字で覚える。開いた元のタブが無いときは -1 にする |
| 配列の中の題名を指すポインタを `open_tab` に渡し、広げてから写している | 空きが無いときに複製すると、解放された領域から題名を写す。複製したタブの題名が空になる | 広げる前に、題名を写しておく |

表の「起きること」の出力は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

初期コードを「基本の例」の入力で「提出」すると、「解放後の使用（main.c:100）」と報告されます。100 行目は `browser->current->opened++;` です。報告の続きには、その領域を解放した場所として、`grow` の中の `realloc`（main.c:74）が出ます。`grow` を呼び出したのは、`open_tab` の 88 行目です。

## 模範解答

```c
// ブラウザのタブを管理する。タブは、アドレスではなく、何番目かを表す添字で覚える
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ブラウザのタブ 1 つ分
typedef struct {
    char title[16]; // 題名
    int opened;     // このタブから開いたタブの数
    int opener;     // 開いた元のタブの添字。無ければ -1
} Tab;

// ブラウザ。タブは、開いた順に、伸びる配列に入れる
typedef struct {
    Tab *tabs;    // タブの並び
    int length;   // いま開いているタブの数
    int capacity; // 領域に入るタブの数（容量）
    int current;  // 表示中のタブの添字。タブが 1 つも無ければ -1
} Browser;

bool grow(Browser *browser);
bool open_tab(Browser *browser, const char *title);
void print_browser(const Browser *browser);

int main(void) {
    Browser browser = {NULL, 0, 0, -1};
    int operation = 0; // 操作の番号
    while (scanf("%d", &operation) == 1) {
        bool ok = true;
        if (operation == 1) {
            char title[16] = "";
            scanf("%15s", title);
            ok = open_tab(&browser, title);
        } else if (operation == 2) {
            ok = open_tab(&browser, browser.tabs[browser.current].title);
        } else if (operation == 3) {
            int number = 0; // タブの番号（1 から）
            scanf("%d", &number);
            browser.current = number - 1;
        } else if (operation == 4) {
            int opener = browser.tabs[browser.current].opener;
            if (opener == -1) {
                printf("開いた元のタブはありません\n");
            } else {
                browser.current = opener;
            }
        } else {
            print_browser(&browser);
        }
        if (!ok) {
            printf("メモリを確保できません\n");
            free(browser.tabs);
            return 1;
        }
    }
    free(browser.tabs);
    return 0;
}

// タブの領域を広げる。広げられなければ false を返す
bool grow(Browser *browser) {
    int n = browser->capacity * 2;
    if (n == 0) {
        n = 2;
    }
    Tab *p = realloc(browser->tabs, n * sizeof(Tab));
    if (p == NULL) {
        return false;
    }
    browser->tabs = p;
    browser->capacity = n;
    return true;
}

// 題名が title のタブを、表示中のタブから開いて、末尾に加える。表示中のタブは変えない。
// ただし、最初のタブは、開いた元のタブが無く、そのまま表示中になる。
// 領域を広げられなければ false を返す
bool open_tab(Browser *browser, const char *title) {
    // title は、広げる領域の中を指していることがある。広げる前に、題名を写しておく
    Tab tab = {"", 0, browser->current};
    strcpy(tab.title, title);
    if (browser->length == browser->capacity) {
        if (!grow(browser)) {
            return false;
        }
    }
    browser->tabs[browser->length] = tab;
    browser->length++;
    if (browser->current == -1) {
        browser->current = 0;
    } else {
        browser->tabs[browser->current].opened++;
    }
    return true;
}

// すべてのタブを、開いた順に 1 行ずつ出力してから、表示中のタブを出力する
void print_browser(const Browser *browser) {
    if (browser->length == 0) {
        printf("タブはありません\n");
        return;
    }
    for (int i = 0; i < browser->length; i++) {
        const Tab *tab = &browser->tabs[i];
        printf("%d: %s ", i + 1, tab->title);
        if (tab->opener == -1) {
            printf("(元: なし, 開いた数: %d)\n", tab->opened);
        } else {
            printf("(元: %s, 開いた数: %d)\n", browser->tabs[tab->opener].title,
                   tab->opened);
        }
    }
    const Tab *current = &browser->tabs[browser->current];
    printf("表示中: %s (開いた数: %d)\n", current->title, current->opened);
}
```

## ポイント

- **広げると、配列の中を指すポインタは、すべて無効になる**: 配列の要素が、同じ配列の別の要素を指しているときも同じです。中身は新しい領域に写されますが、`opener` に入っているアドレスは、元の領域のもののまま写されます。戻った関数のローカル変数や、解放した領域を指すポインタと同じく、指す先より長く生きているポインタです。
- **添字は、領域が移っても変わらない**: このプログラムでは、タブは末尾に加わるだけで、順番が変わらないので、添字で覚えられます。-1 は添字として使わない値なので、「無い」印にできます。添字として使う前に、-1 かどうかを確かめます。
- **引数も、配列の中を指していることがある**: 操作 `1` の `title` は `main` の配列を指すので問題ありませんが、操作 `2` の `title` は、広げる領域の中を指します。`open_tab` だけを読んでも分かりません。広げる前に写しておけば、どちらでも正しく動きます。
- **検査の報告は、2 つの場所を見る**: 解放された領域を使った場所（main.c:100）と、その領域を解放した場所（`grow` の中の `realloc`）の両方を見ると、何がポインタを無効にしたかが分かります。
- **空きがあるときは、誤りが出ない**: テストケースの「広がらないとき」は、初期コードのままでも通ります。少ない入力で正しく動いても、誤りが無いとは言えません。

## よくある間違い

次の例は、直し残しや、別の直し方をした場合です。行番号は、模範解答や初期コードを挙げたとおりに変えたコードのもので、書き方によって変わります。どれも、ビルドの警告は出ません。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### `opener` をポインタのままにする

表示中のタブだけを添字にして、`opener` は初期コードと同じポインタ（無ければ `NULL`）にした場合です。「基本の例」の入力で「実行」すると、1 回目の操作 `5` で `2: news (元: , 開いた数: 0)` と出ます。`news` を加えた後で領域を広げたので、`news` の `opener` は元の領域を指しています。広げた後で加えた `mail` の「元」は、`home` と正しく出ます。「提出」では「解放後の使用（main.c:111）」が報告されます。`print_browser` の、`tab->opener->title` を読む行です。

### 題名を、広げた後で写す

`strcpy(tab.title, title);` を、領域を広げる `if` の後に移した場合です。「複製したときに広がる」の入力で「実行」すると、1 回目の操作 `5` で `3:  (元: map, 開いた数: 0)` と、題名が空になります。「提出」では「解放後の使用（main.c:87）」が報告されます。

この誤りは、「基本の例」の入力では見つかりません。出力は正しく、検査でも誤りは報告されません。「基本の例」では、空きが無いときに、複製をしないからです。

### 広げる前に得た要素のアドレスを使う

添字に変えた後、`open_tab` で、次のように、表示中のタブのアドレス `from` を、広げる前に得ておいた場合です。

```c
Tab *from = NULL; // 表示中のタブ
if (browser->current != -1) {
    from = &browser->tabs[browser->current];
}
// この後で領域を広げて、タブを加える
if (from == NULL) {
    browser->current = 0;
} else {
    from->opened++;
}
```

「基本の例」の入力で「実行」すると、1 回目の操作 `5` で `1: home (元: なし, 開いた数: 1)` と出ます（正しくは 2 です）。領域を広げたときの 1 回分が、解放された領域に書き込まれて失われます。「提出」では「解放後の使用（main.c:97）」が報告されます。`from->opened++;` の行です。メンバーを添字に変えても、アドレスを変数に控えれば、同じ誤りになります。

### 前のポインタの引き算から、新しいアドレスを求める

ポインタのまま、`realloc` の後で、`p + (browser->current - browser->tabs)` のように、新しいアドレスを計算し直す書き方です（複製の題名は、`main` で別の配列に写します）。この環境では、出力は正しく、検査でも誤りは報告されず、正解になります。しかし、`browser->current` と `browser->tabs` は、無効になったポインタです。無効になったポインタの値を計算に使うのは、C の規格では正しくありません。何番目かの番号は、`realloc` を呼び出す前に求めます。

## 別の書き方

次の書き方も正解です。

- 操作 `2` で、`main` が題名を `char title[16]` の配列に写してから、`open_tab` に渡す。`open_tab` に渡すポインタが配列の中を指さないので、`open_tab` は、広げてから写しても正しく動きます。
- `grow` で、`realloc` を呼び出す**前**に、`current` と、すべての `opener` を、添字として別の場所に控えておき、広げた後で、新しい領域のアドレスに直す。引数の `title` は、この方法では直らないので、別に直す必要があります。
