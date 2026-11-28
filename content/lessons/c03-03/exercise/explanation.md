## 考え方

`destroy_player` は、`Player` が持つ名前の領域を解放してから、`Player` そのものの領域を解放します。初期コードは、その後で `player->name = NULL;` を実行しています。

`free(player)` の後も、`player` には、解放した `Player` の領域のアドレスが残っています（ダングリングポインタ）。`player->name = NULL;` は、そのアドレスの先、つまり解放した後の領域に書き込みます。これが解放後の使用です。メモリの検査なしで実行すると、何も起きなかったように見えることがありますが、解放後の使用は未定義動作です。解放した領域は、次の確保で使い回されることがあり、そのときは、ほかのデータを書き換えてしまいます。

直し方は、`destroy_player` の `player->name = NULL;` を消すことです。`Player` の領域ごと解放したので、その中の `name` に `NULL` を入れる意味はありません。

`free` の後に `NULL` を入れる習慣は、解放した領域を指すポインタの変数そのものに当てはめます。このプログラムでは、`main` の配列 `players` の要素が、解放した `Player` を指すポインタなので、`destroy_player` を呼んだ後に `players[i] = NULL;` とします。

## 模範解答

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    char *name;
    int points;
} Player;

/* name を複製した名前と points を持つ Player をヒープに作る。確保に失敗したら NULL を返す。 */
Player *make_player(const char *name, int points) {
    Player *player = malloc(sizeof(Player));
    if (player == NULL) {
        return NULL;
    }
    player->name = malloc(strlen(name) + 1);
    if (player->name == NULL) {
        free(player);
        return NULL;
    }
    strcpy(player->name, name);
    player->points = points;
    return player;
}

/* player が持つ名前の領域と、player を解放する。 */
void destroy_player(Player *player) {
    free(player->name);
    free(player);
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1 || n < 1 || n > 5) {
        return 1;
    }

    Player *players[5];
    for (int i = 0; i < n; i++) {
        char name[16];
        int points;
        if (scanf("%15s %d", name, &points) != 2) {
            return 1;
        }
        players[i] = make_player(name, points);
        if (players[i] == NULL) {
            return 1;
        }
    }

    Player *best = players[0];
    for (int i = 0; i < n; i++) {
        printf("%s: %d\n", players[i]->name, players[i]->points);
        if (players[i]->points > best->points) {
            best = players[i];
        }
    }
    printf("best: %s\n", best->name);

    for (int i = 0; i < n; i++) {
        destroy_player(players[i]);
        /* 解放した領域を指すポインタが残らないように、NULL を入れておく。 */
        players[i] = NULL;
    }
    return 0;
}
```

## ポイント

- **`free` した後もアドレスが残る**: `free` は、ポインタが指す領域を解放するだけで、ポインタの変数の中身は変えません。`free(player)` の後の `player` は、解放した領域を指したままのダングリングポインタです。
- **解放後の読み書き**: ダングリングポインタを通して、解放した領域を読んだり書いたりすると、解放後の使用になります。メモリの検査なしで実行すると、エラーなしで終わることも、誤った値を出すことも、異常終了することもあり、結果は環境や実行によって変わります。
- **解放した領域の使い回し**: 解放した領域は、次の `malloc` で、別のデータのために返されることがあります。ダングリングポインタを通して書き込むと、そのデータを書き換えてしまいます。
- **`free` の後に `NULL` を入れる習慣とその限界**: 解放した後に、ポインタの変数に `NULL` を入れておくと、誤ってそのポインタで読み書きしたときに異常終了するので、誤りに気づけます。ただし、`NULL` が入るのはその変数だけです。同じ領域を指すほかのポインタ（このプログラムでは、`best` や、`destroy_player` の引数の `player`）には、`NULL` は入りません。

## よくある間違い

**解放した領域に書き込む**

初期コードのように、`free(player)` の後に `player->name = NULL;` を実行すると、メモリの検査なしで実行したときは、エラーなしで終わったように見えます。提出すると、次の報告が出ます。

```text
==56287==ERROR: AddressSanitizer: heap-use-after-free on address 0x602000000970 at pc 0x00010268cd30 bp 0x00016d771b70 sp 0x00016d771b68
WRITE of size 8 at 0x602000000970 thread T0
    #0 0x00010268cd2c in destroy_player main.c:31
    #1 0x00010268de5c in main main.c:63
```

`heap-use-after-free` は、解放した後のヒープの領域を使ったこと、`WRITE` は書き込みだったことを示します。`#0` の `destroy_player main.c:31` が、誤りが起きた行（`player->name = NULL;`）です。報告の続きには、その領域を解放した行（`freed by thread T0 here:` の下の `destroy_player main.c:29`）と、確保した行（`previously allocated by thread T0 here:` の下の `make_player main.c:12`）が出ます。

**解放する順序を逆にする**

`free(player);` を先に、`free(player->name);` を後に書くと、`player->name` を読むときには、`player` の領域はもう解放されています。メモリの検査なしで実行すると、表示の後に異常終了することがあります。提出すると、次の報告が出ます。

```text
==56343==ERROR: AddressSanitizer: heap-use-after-free on address 0x602000000970 at pc 0x0001027b4c84 bp 0x00016d649ba0 sp 0x00016d649b98
READ of size 8 at 0x602000000970 thread T0
    #0 0x0001027b4c80 in destroy_player main.c:29
    #1 0x0001027b5db4 in main main.c:61
```

`READ` は、解放した領域を読んだことを示します。`Player` が持つ名前の領域を先に解放し、`Player` の領域は最後に解放します。

**関数の中で、引数に `NULL` を入れる**

`destroy_player` の最後に `player = NULL;` と書いても、メモリの検査で誤りは出ませんが、`main` の `players[i]` には `NULL` が入りません。引数の `player` は、`players[i]` の値をコピーした、別の変数だからです。`free` の後に `NULL` を入れるなら、呼び出し元の `players[i]` に入れます。
