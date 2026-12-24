## 考え方

次の順に組み立てます。

1. **入れ物を決める**: 数の決まらないものが 2 つあります。列車は、名前で探し、出てきた順に出力するので、伸びる配列に入れます。車両は、途中の 1 両を抜いたり、丸ごとつなぎ替えたりするので、連結リストに入れます。構造体は、車両の `Car`、列車の `Train`、列車の並びの `Yard` の 3 つです。
2. **名前はヒープに複製する**: 読み込みに使う配列は、次の操作で別の名前に使われます。列車の名前も荷物の名前も、ヒープに複製してから持ちます。
3. **操作 1（つなぐ）**: 列車を探し、無ければ加えます。車両を 1 両作って、最後尾につなぎます。
4. **操作 2（切り離す）**: 1 つ前の車両を覚えながら先頭からたどり、抜いた車両を返します。`main` が結果を出力してから、解放します。
5. **操作 3（丸ごとつなぐ）**: 車両を作り直さず、最後尾の `next` を、相手の先頭につなぎます。そして、相手の先頭を `NULL` にします。
6. **解放する**: 車両ごとに、荷物の名前と車両を解放します。次に列車の名前、最後に列車の並びを解放します。途中で確保に失敗したときも、同じ `free_yard` でそれまでの分を解放します。

## 模範解答

```c
// 貨物列車の車両を操作のとおりにつなぎ替え、最後に、列車ごとの車両の数と重さと荷物を出力する
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 車両 1 両分のノード
typedef struct Car {
    char *cargo;      // 荷物の名前（ヒープの領域）
    int weight;       // 重さ（トン）
    struct Car *next; // すぐ後ろの車両。最後尾なら NULL
} Car;

// 列車 1 本分
typedef struct {
    char *name; // 列車の名前（ヒープの領域）
    Car *head;  // 先頭の車両。1 両も無ければ NULL
} Train;

// 列車を、はじめて出てきた順に並べた、伸びる配列
typedef struct {
    Train *trains; // 列車の並び
    int length;    // いま入っている列車の数
    int capacity;  // 領域に入る列車の数（容量）
} Yard;

char *copy_string(const char *text);
int find_train(const Yard *yard, const char *name);
bool add_train(Yard *yard, const char *name);
Car *make_car(const char *cargo, int weight);
void append_cars(Train *train, Car *cars);
bool add_car(Yard *yard, const char *name, const char *cargo, int weight);
Car *detach_car(Train *train, const char *cargo);
void print_train(const Train *train);
void free_car(Car *car);
void free_yard(Yard *yard);

int main(void) {
    Yard yard = {NULL, 0, 0};
    int operation = 0; // 操作の番号
    while (scanf("%d", &operation) == 1) {
        char name[21] = "";  // 列車の名前
        char cargo[21] = ""; // 荷物の名前
        char other[21] = ""; // もう 1 本の列車の名前
        int weight = 0;      // 重さ（トン）
        if (operation == 1) {
            scanf("%20s %20s %d", name, cargo, &weight);
            if (!add_car(&yard, name, cargo, weight)) {
                printf("メモリを確保できません\n");
                free_yard(&yard);
                return 1;
            }
        } else if (operation == 2) {
            scanf("%20s %20s", name, cargo);
            Car *car = detach_car(&yard.trains[find_train(&yard, name)], cargo);
            if (car == NULL) {
                printf("%s に %s の車両はありません\n", name, cargo);
            } else {
                printf("%s から %s (%d トン) を切り離しました\n", name, car->cargo, car->weight);
                free_car(car);
            }
        } else {
            scanf("%20s %20s", name, other);
            Train *from = &yard.trains[find_train(&yard, other)];
            append_cars(&yard.trains[find_train(&yard, name)], from->head);
            from->head = NULL; // 車両は、もう 1 本の列車に移ったので、手放す
        }
    }
    for (int i = 0; i < yard.length; i++) {
        print_train(&yard.trains[i]);
    }
    free_yard(&yard);
    return 0;
}

// 文字列をヒープに複製して返す。領域を確保できなければ NULL を返す
char *copy_string(const char *text) {
    char *copy = malloc(strlen(text) + 1);
    if (copy == NULL) {
        return NULL;
    }
    strcpy(copy, text);
    return copy;
}

// 名前が name の列車を探して、その添字を返す。無ければ -1 を返す
int find_train(const Yard *yard, const char *name) {
    for (int i = 0; i < yard->length; i++) {
        if (strcmp(yard->trains[i].name, name) == 0) {
            return i;
        }
    }
    return -1;
}

// 車両の無い列車を、並びの最後に加える。領域を確保できなければ false を返す
bool add_train(Yard *yard, const char *name) {
    if (yard->length == yard->capacity) {
        int capacity = 4;
        if (yard->capacity > 0) {
            capacity = yard->capacity * 2;
        }
        Train *trains = realloc(yard->trains, capacity * sizeof(Train));
        if (trains == NULL) {
            return false;
        }
        yard->trains = trains; // 領域が移ったときのために、必ず入れ直す
        yard->capacity = capacity;
    }
    char *copy = copy_string(name);
    if (copy == NULL) {
        return false;
    }
    yard->trains[yard->length].name = copy;
    yard->trains[yard->length].head = NULL;
    yard->length++;
    return true;
}

// 車両を 1 両作って返す。領域を確保できなければ NULL を返す
Car *make_car(const char *cargo, int weight) {
    Car *car = malloc(sizeof(Car));
    if (car == NULL) {
        return NULL;
    }
    car->cargo = copy_string(cargo);
    if (car->cargo == NULL) {
        free(car);
        return NULL;
    }
    car->weight = weight;
    car->next = NULL;
    return car;
}

// cars から後ろにつながっている車両を、すべて、列車の最後尾につなぐ
void append_cars(Train *train, Car *cars) {
    if (train->head == NULL) {
        train->head = cars;
        return;
    }
    Car *last = train->head;
    while (last->next != NULL) {
        last = last->next;
    }
    last->next = cars;
}

// 名前が name の列車の最後尾に、車両を 1 両つなぐ。列車が無ければ、先に加える。
// 領域を確保できなければ false を返す
bool add_car(Yard *yard, const char *name, const char *cargo, int weight) {
    int index = find_train(yard, name);
    if (index == -1) {
        if (!add_train(yard, name)) {
            return false;
        }
        index = yard->length - 1;
    }
    Car *car = make_car(cargo, weight);
    if (car == NULL) {
        return false;
    }
    append_cars(&yard->trains[index], car);
    return true;
}

// 荷物が cargo の車両のうち、いちばん前の 1 両を列車から抜いて返す。無ければ NULL を返す
Car *detach_car(Train *train, const char *cargo) {
    Car *prev = NULL; // car の 1 つ前の車両。car が先頭なら NULL
    Car *car = train->head;
    while (car != NULL && strcmp(car->cargo, cargo) != 0) {
        prev = car;
        car = car->next;
    }
    if (car == NULL) {
        return NULL;
    }
    if (prev == NULL) {
        train->head = car->next;
    } else {
        prev->next = car->next;
    }
    return car;
}

// 列車の車両の数と、重さの合計と、荷物の名前を、1 行で出力する
void print_train(const Train *train) {
    int count = 0;
    int total = 0;
    for (const Car *car = train->head; car != NULL; car = car->next) {
        count++;
        total = total + car->weight;
    }
    printf("%s %d 両 %d トン:", train->name, count, total);
    for (const Car *car = train->head; car != NULL; car = car->next) {
        printf(" %s", car->cargo);
    }
    printf("\n");
}

// 車両 1 両分の領域を解放する
void free_car(Car *car) {
    free(car->cargo);
    free(car);
}

// すべての列車と車両の領域を解放する
void free_yard(Yard *yard) {
    for (int i = 0; i < yard->length; i++) {
        Car *car = yard->trains[i].head;
        while (car != NULL) {
            Car *next = car->next; // car を解放する前に、次の車両を覚えておく
            free_car(car);
            car = next;
        }
        free(yard->trains[i].name);
    }
    free(yard->trains);
}
```

## ポイント

- **領域ごとに、解放する場所を 1 つに決める**: 確保する領域は、荷物の名前、車両、列車の名前、列車の並びの 4 種類です。どの車両も、いつも 1 本の列車だけから指されているようにすれば、最後に列車ごとに解放するだけで、解放し忘れも、同じ車両を 2 回解放することもありません。操作 3 で相手の先頭を `NULL` にするのは、このためです。操作 2 で抜いた車両は、どの列車からも指されなくなるので、その場で解放します。
- **つなぎ替えは、ポインタを書き換えるだけ**: 何両あっても、車両の中身は写しません（最後尾を探すために、つなぐ先の車両はたどります）。
- **列車を書き換える関数には、アドレスを渡す**: `append_cars` は先頭が変わることがあるので、`Train` を指すポインタを受け取ります。読むだけの `print_train` は、`const` を付けたポインタを受け取ります。
- **並びを広げたら、返ってきたアドレスを使う**: `realloc` は、領域を別の場所へ移すことがあります。移っても、`Train` の中のアドレス（名前と先頭の車両）はそのまま写されるので、車両の連結リストは作り直さなくてかまいません。
- **0 両の列車**: `head` が `NULL` のときは、最後尾の車両が無いので、`append_cars` は先頭に入れます。たどる繰り返しは、`head` が `NULL` なら 1 回も実行されないので、出力と解放では、特別に扱わなくて済みます。
- **`find_train` の結果を、確かめずに添字にしているところ**: 操作 2・3 に出てくる列車は、もう出てきた名前だと、制約で決まっているからです。決まっていなければ、`-1` かどうかを確かめる必要があります。
- **別の書き方**: 次の書き方でも正解になります。
  - `Train` に、最後尾の車両を指すポインタや、車両の数、重さの合計を持たせます。つなぐときや出力するときに、たどらなくて済む代わりに、つなぐ・切り離す・つなぎ替えるのすべてで、持たせた値も直す必要があります。
  - 列車を探す関数が、添字ではなく、`Train` を指すポインタを返します（無ければ `NULL`）。列車を加えると並びが別の場所へ移ることがあるので、加えた後は探し直します（C3-6「無効になるポインタ」で学びます）。
  - 並びのはじめの容量や、広げ方を変えます。

## よくある間違い

次の例は、どれも模範解答の一部だけを、挙げたとおりに変えて動かした結果です。行番号は、模範解答のものです。「実行」の結果は、環境や実行のたびに変わることがあります。

### つなぎ替えた後、元の列車が車両を指したまま

66 行目の `from->head = NULL;` を消して、空の行にした場合です。ビルドで警告は出ません。

同じ車両を、2 本の列車が指すことになります。問題の「例」の「実行」のある 1 回では、最後の行が次のようになり、`iron` が両方の列車に出ました。その後、`free` のエラー（`malloc: *** error for object` で始まる文）と、`シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）` が表示されました。

```
west 1 両 60 トン: iron
```

提出すると「解放後の使用（main.c:212）」になり、次の行で終わる報告が出ます。`east` の車両として解放した `iron` を、`west` の車両としてもう一度読んでいます。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:212 in free_yard
```

4 件目のテストケースでは、同じ列車をもう一度つなぐことになるので、車両の並びが輪になります（最後尾の車両の `next` が、前のほうの車両を指します）。最後尾を探す繰り返しが終わらず、時間切れになります。

### 列車の名前を複製しない

110〜113 行目を消して空の行にし、114 行目を次のように書いた場合です。

```c
    yard->trains[yard->length].name = name;
```

次の警告が出ます。`const` は「指す先を書き換えない約束」なので、`const` の付いた `name` を、`const` の付かないメンバーにそのまま入れると警告されます。引数から `const` を外したり、キャストしたりして警告を消しても、誤りは直りません。

```
main.c:114:37: warning: assigning to 'char *' from 'const char *' discards qualifiers [-Wincompatible-pointer-types-discards-qualifiers]
```

列車の `name` メンバーに入るのは、操作を読み込む `main` の配列 `name` のアドレスです。この環境では、この配列はいつも同じ場所にあるので、列車の名前が、いつも、いま `name` に読んだ名前と同じになります。そのため、1 本目の列車を加えた後は、操作 1・2 で読んだ名前では、いつも 1 本目の列車が見つかり、2 本目の列車が加わりません。

問題の「例」を提出すると「範囲外アクセス（main.c:65）」になり、次の行で終わる報告が出ます。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:65 in main
```

操作 `3 east west` では、`west` を別の配列 `other` に読みます。1 本目の列車の名前は、`name` の中身の `east` なので、`west` とは一致せず、見つかりません。`find_train` が `-1` を返し、並びの 1 つ手前を読みます。

「実行」のある 1 回では、次の 2 行を出力した後、SIGABRT で異常終了しました（`west` の行はありません）。正しそうに見える行は、たまたまです。

```
west から coal (30 トン) を切り離しました
east 3 両 150 トン: rice oil iron
```

### 最後尾を行き過ぎる

143 行目を、次のように書いた場合です。ビルドで警告は出ません。

```c
    while (last != NULL) {
```

繰り返しが終わったとき、`last` は必ず `NULL` なので、146 行目で `NULL` のポインタを使って書き込みます。

問題の「例」の「実行」のある 1 回では、`シグナル SIGSEGV で終了しました（不正なメモリアクセス）` と表示されました。提出すると「NULL や無効なアドレスへのアクセス（main.c:146）」になり、次の報告が出ます。

```
main.c:146:11: runtime error: member access within null pointer of type 'Car' (aka 'struct Car')
```

### 先頭の車両を切り離すときを分けない

178〜182 行目の `if`・`else` をやめて、181 行目を次の 1 行にした場合です（ほかの 4 行は空の行にします）。ビルドで警告は出ません。

```c
    prev->next = car->next;
```

先頭の車両を切り離すときは、`prev` が `NULL` です。問題の「例」の「実行」のある 1 回では、`シグナル SIGSEGV で終了しました（不正なメモリアクセス）` と表示されました。提出すると「NULL や無効なアドレスへのアクセス（main.c:181）」になり、次の報告が出ます。

```
main.c:181:11: runtime error: member access within null pointer of type 'Car' (aka 'struct Car')
```

### 列車のコピーにつなぐ

163 行目を、次の 2 行にした場合です。ビルドで警告は出ません。

```c
    Train train = yard->trains[index];
    append_cars(&train, car);
```

`train` は要素のコピーなので、`head` を変えても、並びの中の列車は変わりません。問題の「例」の出力は次の 3 行になり、提出では不正解になります。つながらなかった車両は、解放もされません。

```
west に coal の車両はありません
east 0 両 0 トン:
west 0 両 0 トン:
```

### 切り離した車両を解放しない

60 行目の `free_car(car);` を消して、空の行にした場合です。ビルドで警告は出ません。

問題の「例」の出力は正しいままですが、提出すると「メモリリーク」になり、次の報告が出ます。車両の 24 バイトと、荷物の名前 `coal` の 5 バイトです（大きさは、この環境でのものです）。

```
解放されていない領域が 2 件あります（合計 29 バイト）。
```

### 広げる大きさを、ポインタの大きさで計算する

103 行目の `sizeof(Train)` を、`sizeof(Train *)` にした場合です。ビルドで警告は出ません。

```c
        Train *trains = realloc(yard->trains, capacity * sizeof(Train *));
```

この環境では、`Train` は 16 バイト、ポインタは 8 バイトなので、容量の半分の数の列車しか入りません。それでも、列車が 2 本の「例」では、出力も正しく、メモリの検査も通ります。

5 件目のテストケースでは、「実行」のある 1 回で、`シグナル SIGBUS で終了しました（不正なアドレスへのアクセス）` と表示されました。提出すると「範囲外アクセス（main.c:114）」になり、次の行で終わる報告が出ます。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:114 in add_train
```

「例」が通っても、数が増えたときに誤りが表れることがあります。
