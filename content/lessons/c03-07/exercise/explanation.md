## 考え方

構造体を `=` でコピーすると、ポインタのメンバーは、アドレスだけがコピーされます。指す先の領域は、増えません。そこで、このプログラムで、構造体を `=` でコピーしているところを、すべて挙げます。

`Board` のポインタのメンバーは `notes` で、その指す先の `Note` にも、ポインタのメンバー `text` があります。指す先が 2 段になっているので、どちらの段も確かめます。

| 誤り | 起きること | 直し方 |
| --- | --- | --- |
| 控えを取るときの `saved = board;` | 控えとボードが、同じ付箋の並びを指す。ボードを変えると、控えも変わる。並びが広がって移ると、控えは解放された領域を指す。最後に両方を解放すると、二重解放になる。前の控えの領域も、解放されない | 並びも文も、新しい領域に複製する。前の控えの領域は解放する |
| 控えに戻すときの `board = saved;` | 同じように、領域を共有する。戻した後の変更が、控えにも入る。戻す前のボードの領域は、解放されない（メモリリーク） | 控えから複製する。戻す前のボードの領域は解放する |
| 付箋を複製するときの `board->notes[board->length] = board->notes[index];` | 2 枚の付箋が、同じ文の領域を指す。片方を書き直すと、もう片方は、解放された領域を指す | 文も複製する |

初期コードを「基本の例」の入力で「実行」すると、控えに戻しても `milk` に戻らず、最後は 1 番の文が空になって、シグナル SIGABRT で終了します。この結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

「提出」すると、「解放後の使用（main.c:144）」と報告されます。144 行目は、`print_board` の `printf` です。報告の続きには、その領域を解放した場所として、`rewrite_note` の `free(note->text);`（main.c:121）が出ます。操作 `4 1` で貼った 3 番の付箋が、1 番の付箋と同じ文の領域を指していたので、操作 `2 3 juice` で 3 番を書き直すと、1 番の文の領域が解放され、最後の操作 `7` がその領域を読みます。付箋の複製だけを直しても、控えとボードが同じ領域を指したままなので、別の誤りが報告されます。

## 模範解答

```c
// 付箋を貼るボードを管理する。付箋やボードをコピーするときは、文の領域まで複製する
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 付箋 1 枚分
typedef struct {
    char *text; // 書いてある文（ヒープの領域）
    int stars;  // 星の数
} Note;

// 付箋を貼るボード。付箋は、貼った順に、伸びる配列に入れる
typedef struct {
    Note *notes;  // 付箋の並び（ヒープの領域）
    int length;   // いま貼ってある付箋の数
    int capacity; // 領域に入る付箋の数（容量）
} Board;

char *copy_text(const char *text);
bool grow(Board *board);
bool add_note(Board *board, const char *text);
bool rewrite_note(Note *note, const char *text);
bool duplicate_note(Board *board, int index);
bool copy_board(Board *to, const Board *from);
void print_board(const Board *board);
void free_board(Board *board);

int main(void) {
    Board board = {NULL, 0, 0}; // いまのボード
    Board saved = {NULL, 0, 0}; // ボードの控え
    int operation = 0;          // 操作の番号
    while (scanf("%d", &operation) == 1) {
        bool ok = true;
        int number = 0;     // 付箋の番号（1 から）
        char text[21] = ""; // 付箋に書く文
        if (operation == 1) {
            scanf("%20s", text);
            ok = add_note(&board, text);
        } else if (operation == 2) {
            scanf("%d %20s", &number, text);
            ok = rewrite_note(&board.notes[number - 1], text);
        } else if (operation == 3) {
            scanf("%d", &number);
            board.notes[number - 1].stars++;
        } else if (operation == 4) {
            scanf("%d", &number);
            ok = duplicate_note(&board, number - 1);
        } else if (operation == 5) {
            ok = copy_board(&saved, &board);
        } else if (operation == 6) {
            ok = copy_board(&board, &saved);
        } else {
            print_board(&board);
        }
        if (!ok) {
            printf("メモリを確保できません\n");
            free_board(&board);
            free_board(&saved);
            return 1;
        }
    }
    free_board(&board);
    free_board(&saved);
    return 0;
}

// 文字列 text を、ヒープに複製して返す。領域を確保できなければ NULL を返す
char *copy_text(const char *text) {
    char *copy = malloc(strlen(text) + 1);
    if (copy == NULL) {
        return NULL;
    }
    strcpy(copy, text);
    return copy;
}

// 付箋の領域を広げる。広げられなければ false を返す
bool grow(Board *board) {
    int n = board->capacity * 2;
    if (n == 0) {
        n = 4;
    }
    Note *p = realloc(board->notes, n * sizeof(Note));
    if (p == NULL) {
        return false;
    }
    board->notes = p;
    board->capacity = n;
    return true;
}

// 文が text で、星の無い付箋を、最後に貼る。領域を確保できなければ false を返す
bool add_note(Board *board, const char *text) {
    if (board->length == board->capacity) {
        if (!grow(board)) {
            return false;
        }
    }
    char *copy = copy_text(text);
    if (copy == NULL) {
        return false;
    }
    board->notes[board->length].text = copy;
    board->notes[board->length].stars = 0;
    board->length++;
    return true;
}

// 付箋の文を、text に書き直す。領域を確保できなければ、何も変えずに false を返す
bool rewrite_note(Note *note, const char *text) {
    char *copy = copy_text(text);
    if (copy == NULL) {
        return false;
    }
    free(note->text);
    note->text = copy;
    return true;
}

// notes[index] と同じ文、同じ星の数の付箋を、最後に貼る。領域を確保できなければ false を返す
bool duplicate_note(Board *board, int index) {
    if (!add_note(board, board->notes[index].text)) {
        return false;
    }
    board->notes[board->length - 1].stars = board->notes[index].stars;
    return true;
}

// from のボードを、付箋の文の領域まで複製して、to に入れる。to の前の領域は解放する。
// 領域を確保できなければ、to を変えずに false を返す
bool copy_board(Board *to, const Board *from) {
    Board copy = {NULL, 0, 0};
    if (from->length > 0) {
        copy.notes = malloc(from->length * sizeof(Note));
        if (copy.notes == NULL) {
            return false;
        }
        copy.capacity = from->length; // 容量は、確保した大きさに合わせる
    }
    for (int i = 0; i < from->length; i++) {
        copy.notes[i].text = copy_text(from->notes[i].text);
        if (copy.notes[i].text == NULL) {
            free_board(&copy); // 複製できた付箋の分だけを解放する
            return false;
        }
        copy.notes[i].stars = from->notes[i].stars;
        copy.length++;
    }
    free_board(to);
    *to = copy; // copy は、もう使わない。領域は to が引き継ぐ
    return true;
}

// すべての付箋を、貼った順に 1 行ずつ出力する
void print_board(const Board *board) {
    if (board->length == 0) {
        printf("付箋はありません\n");
    }
    for (int i = 0; i < board->length; i++) {
        printf("%d: %s (星 %d)\n", i + 1, board->notes[i].text, board->notes[i].stars);
    }
}

// ボードの領域を、付箋の文の領域も含めて、すべて解放する
void free_board(Board *board) {
    for (int i = 0; i < board->length; i++) {
        free(board->notes[i].text);
    }
    free(board->notes);
}
```

## ポイント

- **構造体の `=` は、領域を増やさない**: コピーされるのは、ポインタのメンバーに入っているアドレスです。`length`・`capacity`・`stars` は整数なので、コピーした後は別々の値になります。
- **指す先の中のポインタも、たどって複製する**: 付箋の並びを複製しただけでは、中の `text` が共有されたままです。このボードが使う領域は、並びの 1 つと、付箋の枚数の分の文の領域で、そのすべてを新しく確保します。
- **容量は、確保した大きさに合わせる**: `copy_board` が確保するのは `from->length` 枚分なので、容量も `from->length` にします。
- **前の領域を解放してから、入れ替える**: `to` が前に持っていた領域は、入れ替えると手がかりが無くなるので、その前に解放します。複製を作り終えてから解放すると、途中で確保に失敗しても、元のボードが残ります。
- **使い終わる構造体からは、`=` でコピーしてよい**: `*to = copy;` は浅いコピーですが、`copy` はもう使いません。領域を指して使い続けるのは `to` だけになるので、問題になりません。
- **付箋の無いボードでは、`malloc(0)` を呼び出さない**: `malloc(0)` が `NULL` を返すかどうかは処理系が決めるので、確保の失敗と区別できないことがあります。`notes` が `NULL`、容量が 0 のボードにしておけば、後で `grow` が広げます。
- **文の領域は、並びを広げても移らない**: `duplicate_note` は、`board->notes[index].text` を `add_note` に渡しています。`add_note` の中で並びが広がって移っても、文の領域は並びとは別に確保したものなので、このアドレスは無効になりません。星の数は、`add_note` から戻った後に、`board->notes` をもう一度使って読みます。

## よくある間違い

次の例は、直し残しや、別の直し方をした場合です。行番号は、模範解答を挙げたとおりに変えたコードのもので、書き方によって変わります。どれも、ビルドの警告は出ません。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### 付箋の並びだけを複製する

`copy_board` の繰り返しの中で、付箋を `=` でコピーした場合です。

```c
for (int i = 0; i < from->length; i++) {
    copy.notes[i] = from->notes[i];
    copy.length++;
}
```

並びは別の領域になりますが、付箋の文の領域は共有されたままです。「基本の例」の入力で「実行」すると、控えに戻した後の出力で、1 番の文が空になり、2 番の文が壊れた文字になって、「シグナル SIGTRAP で終了しました」と表示されます。「提出」では「解放後の使用（main.c:156）」が報告されます。`print_board` の `printf` の行で、その領域を解放したのは `rewrite_note`（main.c:116）です。

### 容量を、コピー元のまま写す

確保するのは `from->length` 枚分のまま、容量を次のようにした場合です。

```c
copy.capacity = from->capacity;
```

`add_note` は、空きがあると判断して、並びを広げずに、確保した領域の外に書き込みます。「基本の例」の入力で「実行」すると、控えに戻して 1 枚加えた後、2 番の文が壊れ、シグナル SIGABRT で終了します。「提出」では「範囲外アクセス（main.c:104）」が報告されます。`add_note` が新しい付箋を書き込む行で、報告の最後は `SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:104 in add_note` です。

### 前の領域を解放しない

`copy_board` に `free_board(to);` を書かなかった場合です。「基本の例」の入力で「実行」すると、正しい出力になります。しかし「提出」では「メモリリーク」になり、`解放されていない領域が 3 件あります（合計 76 バイト）。` と報告されます。戻す前のボードの、並び（64 バイト）と、2 枚の付箋の文です。

### `duplicate_note` を直し忘れる

控えの操作だけを直した場合です。「基本の例」の入力で「実行」すると、最後の出力の 1 番の文が空になり、シグナル SIGABRT で終了します。「提出」では「解放後の使用（main.c:164）」が報告されます。

### 控えを移して、ボードに戻す

操作 `6` で、控えの構造体をそのまま `board` に入れて、控えを空にする場合です。

```c
free_board(&board);
board = saved;
saved.notes = NULL;
saved.length = 0;
saved.capacity = 0;
```

領域を指すのは 1 つの構造体だけになるので、メモリの誤りは報告されません。しかし、控えが残らないので、続けて戻せません。テストケースの「控えに何度も戻る」では、2 回目に戻した後の出力が `付箋はありません` になり、不正解になります。

## 別の書き方

次の書き方も正解です。

- `copy_board` で、空の `Board` に、`add_note` で付箋を 1 枚ずつ加え、星の数を写す。並びの確保と容量は `add_note` に任せられるので、短くなります。

```c
bool copy_board(Board *to, const Board *from) {
    Board copy = {NULL, 0, 0};
    for (int i = 0; i < from->length; i++) {
        if (!add_note(&copy, from->notes[i].text)) {
            free_board(&copy);
            return false;
        }
        copy.notes[i].stars = from->notes[i].stars;
    }
    free_board(to);
    *to = copy;
    return true;
}
```

- `copy_board` が、複製した `Board` を戻り値で返す（動画の `copy_table` と同じ形）。呼び出し元で、前のボードを解放してから、戻り値を入れます。確保の失敗を呼び出し元に伝える方法は、別に決めます。
- `duplicate_note` で、並びに空きを作った後、`copy_text` で文を複製して入れる。
- `copy_board` で、`from->capacity` 枚分を確保して、容量も同じ値にする（容量が 0 のときは、確保しないようにします）。
