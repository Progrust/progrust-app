## 考え方

`Profile` は、名前を指すポインタ `name` と、得点 `points` を持つ構造体です。名前の文字列はヒープに確保されていて、その領域を解放する責任は、`Profile` を持つ側（`destroy_profile` を呼ぶ側）にあります。バックアップの `Profile` も、元の `Profile` とは別に、自分の名前の領域を持たなければなりません。

初期コードには、誤りが 2 つあります。

1. `copy_profile` が、名前の文字列を入れる領域を、`strlen(src->name)` バイトだけ確保しています。文字列の終端の `'\0'` の分が足りないので、`strcpy` が確保した領域の 1 バイト先まで書き込みます。領域の大きさは `strlen(src->name) + 1` にします。
2. `main` が、バックアップの `Profile` の名前を解放しないまま、配列 `backups` だけを `free` しています。配列を解放しても、配列の要素が指す名前の領域は解放されません。`backups` を `free` する前に、すべての要素に `destroy_profile` を呼びます。

1 つ目を直しただけでは、提出するとメモリリークが報告されます。2 つ目も直すと、確保した領域がすべて解放されます。

## 模範解答

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    char *name;
    int points;
} Profile;

/* name を複製して Profile を作る。複製した name は Profile が持ち、destroy_profile で解放する。確保に失敗したら、name が NULL の Profile を返す。 */
Profile make_profile(const char *name, int points) {
    Profile p;
    p.name = malloc(strlen(name) + 1);
    p.points = points;
    if (p.name != NULL) {
        strcpy(p.name, name);
    }
    return p;
}

/* Profile が持つ name を解放する。 */
void destroy_profile(Profile *p) {
    free(p->name);
    p->name = NULL;
}

/* src と同じ内容の、別の Profile を返す。確保に失敗したら、name が NULL の Profile を返す。 */
Profile copy_profile(const Profile *src) {
    Profile copy;
    copy.name = malloc(strlen(src->name) + 1);
    copy.points = src->points;
    if (copy.name != NULL) {
        strcpy(copy.name, src->name);
    }
    return copy;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1 || n < 1) {
        return 1;
    }

    Profile *originals = malloc(n * sizeof(Profile));
    Profile *backups = malloc(n * sizeof(Profile));
    if (originals == NULL || backups == NULL) {
        return 1;
    }

    for (int i = 0; i < n; i++) {
        char name[16];
        int points;
        if (scanf("%15s %d", name, &points) != 2) {
            return 1;
        }
        originals[i] = make_profile(name, points);
        backups[i] = copy_profile(&originals[i]);
        if (originals[i].name == NULL || backups[i].name == NULL) {
            return 1;
        }
    }

    /* 元の Profile は、バックアップを作ったら不要になる。 */
    for (int i = 0; i < n; i++) {
        destroy_profile(&originals[i]);
    }
    free(originals);

    int total = 0;
    for (int i = 0; i < n; i++) {
        printf("%s: %d\n", backups[i].name, backups[i].points);
        total += backups[i].points;
    }
    printf("total: %d\n", total);

    for (int i = 0; i < n; i++) {
        destroy_profile(&backups[i]);
    }
    free(backups);
    return 0;
}
```

## ポイント

- **ヒープの確保と解放**: `malloc` で確保した領域は、`free` するまで残ります。`Profile` の配列と、各 `Profile` の名前の、2 段階で確保しているので、解放も 2 段階（先に名前、次に配列）で行います。
- **終端の `'\0'`**: 文字列を複製する領域には、文字数に 1 を足した大きさが要ります。足りなくても、コンパイルは通り、実行もふつうに終わることがありますが、領域の外への書き込みは未定義動作です。
- **浅いコピーと深いコピー**: ポインタを持つ構造体を代入すると、ポインタの値だけがコピーされます。バックアップを作るには、指す先の文字列まで複製（深いコピー）します。
- **メモリリーク**: 確保した領域は、プログラムが終わるまでにすべて解放します。配列だけを解放しても、配列の要素が指す領域は解放されません。
- **誰が解放するのか**: 名前の領域は、その `Profile` が持ちます。`make_profile` と `copy_profile` で作った `Profile` は、`destroy_profile` で壊します。作る関数と壊す関数を対にしておくと、解放し忘れや二重解放を防ぎやすくなります。

## よくある間違い

**終端の `'\0'` の分を確保しない**

初期コードのように `malloc(strlen(src->name))` とすると、`strcpy` が確保した領域の外へ書き込みます。メモリの検査なしで実行すると、エラーなしで動いたように見えます。提出すると、次の報告が出ます。

```text
==24936==ERROR: AddressSanitizer: heap-buffer-overflow on address 0x602000000995 at pc 0x000101592af4 bp 0x00016f215b30 sp 0x00016f2152e0
WRITE of size 6 at 0x602000000995 thread T0
    #0 0x000101592af0 in strcpy+0x458 (libclang_rt.asan_osx_dynamic.dylib:arm64e+0x3aaf0)
    #1 0x000100be8ed0 in copy_profile main.c:35
    #2 0x000100be95cc in main main.c:59
```

`#1` の `copy_profile main.c:35` が、誤りが起きた行です。`0x602000000995 is located 0 bytes after 5-byte region` は、5 バイトの領域のすぐ後ろに書き込んだことを示します。`"alice"` は 5 文字ですが、終端の `'\0'` を含めると 6 バイト要ります。

**名前を解放しないで配列だけを `free` する**

`free(backups)` だけでは、各要素の `name` が指す領域は解放されません。提出すると、メモリリークとして、解放されていない領域の件数とバイト数が出ます。

**ポインタをそのまま代入してコピーを作る**

`Profile copy = *src;` のように代入すると、`name` のポインタだけがコピーされ、元の `Profile` とバックアップが同じ領域を指します。元の `Profile` を `destroy_profile` で解放した後にバックアップの名前を読むと、解放後の使用になり、バックアップも解放すると二重解放になります。バックアップが持つ名前は、`malloc` と `strcpy` で複製した別の領域にします。
