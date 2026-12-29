## 考え方

### 領域ごとに、所有者を答える

このプログラムがヒープに確保する領域は、4 種類です。それぞれを誰が所有しているかを、宣言の前のコメントの取り決めから答えます。

| 領域 | 所有者 | 解放する場所 |
| --- | --- | --- |
| 計画の並び | 一覧 | `free_planner` |
| 計画の名前、行き先の並び、場所の名前 | その計画（計画は、一覧に加えた後は一覧が、加える前は `main` が所有する） | `free_trip` |

そのうえで、操作ごとに「関数を呼び出した後、この計画は誰が所有しているか」を確かめます。

### 初期コードの誤り

| 誤り | その誤りだけを残したときに起きること | 直し方 |
| --- | --- | --- |
| 開いている計画を、並びの中を指すポインタ `open` で覚えている | 操作 `4` で並びが広がると、ポインタが無効になる（2 件目のテストケースの入力で「解放後の使用」）。広がらなくても、前の計画を取り除くと、同じ場所に詰められた隣の計画を指す（4 件目で不正解。メモリの検査は何も報告しない） | 添字で覚える（開いていなければ -1）。開いている計画より前を取り除いたら、1 つ減らす |
| 同じ名前の計画があるとき、作った計画を解放していない | 3 件目で「メモリリーク」（7 件、117 バイト） | `free_trip` で解放する |
| `copy_trip` が、構造体を `=` でコピーして、名前だけを複製している | 2 つの計画が、行き先の領域を共有する。「例」で「解放後の使用」 | 行き先の並びと、場所の名前まで複製する |
| 操作 `6` で、取り除いた後に、その場所をポインタで読んでいる | 「例」で `tokai (4 泊) を取りやめました` と、隣の計画が出る | 泊数の合計を、取り除く前に求めておく。名前は、読み込んだ `name` にある |
| `remove_trip` が、`free_trip` を使わずに `free` を 2 回呼び出し、場所の名前を解放していない | 「例」で「メモリリーク」（4 件、22 バイト） | `free_trip` で解放する |
| `remove_trip` の、詰める繰り返しが 1 回多い | 並びがいっぱいのとき、最後の要素の次を読む（4 件目で「範囲外アクセス」）。空きがあるときは、使っていない要素を写すだけなので、表に出ない | 条件を `i < planner->length - 1` にする |

### 報告された行と、原因の行

初期コードのまま「例」の入力を与えると、「実行」では、計画の一覧と `tokai (1 泊) を取りやめました` が出た後に、`シグナル SIGSEGV で終了しました（不正なメモリアクセス）` と表示されます（この環境のある 1 回の結果で、環境や実行のたびに変わることがあります）。

「提出」では「解放後の使用（main.c:186）」になり、次の行で終わる報告が出ます。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:186 in count_nights
```

186 行目は、`count_nights` が行き先の並びを読む行です。最後の操作 `7` で、一覧に残っている `kansai` の泊数を数えようとしています。この並びは `spring` と共有していて、`spring` を取りやめたときに解放されました。解放した場所は `remove_trip` の 223 行目で、その呼び出し元は操作 `6`（114 行目）です。

ところが、186 行目や 223 行目を直しても、この報告は消えません。223 行目の近くには、場所の名前を解放していない別の誤りがありますが、`free_trip` に直しても、同じ「解放後の使用」が報告されます。原因は、`spring` を作ったときの浅いコピー（143 行目の `Trip trip = *from;`）で、`kansai` と `spring` が行き先の並びを共有していることです。報告に出るのは、領域を使った場所、解放した場所、確保した場所と、それぞれの呼び出し元で、143 行目は出ません。報告された領域を、ほかにどの計画が指しているか、いつから指しているかを、自分でたどります。

### 直す順番で、見える誤りが変わる

誤りは重なっています。たとえば、同じ名前の計画の解放漏れだけを先に直して `free_trip` を呼び出すと、浅いコピーが残っている間は、操作 `4` で、元の計画の行き先まで解放してしまいます。1 つ直して別の報告が出ても、直し方が間違っていたとは限りません。

### 操作 5 を書く

操作 `5` は、直した関数を組み合わせて書けます。`add_stop` で行き先を開いている計画に 1 つずつ加えてから、`remove_trip` で元の計画を取り除きます。`add_stop` は場所の名前を複製し、`remove_trip` は元の計画をまるごと解放するので、同じ領域を 2 つの計画が持つことはありません。

## 模範解答

```c
// 旅行の計画を管理する。計画は、アドレスではなく、何番目かを表す添字で覚える
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 行き先 1 か所分
typedef struct {
    char *place; // 場所の名前（ヒープの領域）
    int nights;  // 泊数
} Stop;

// 旅行の計画 1 つ分。行き先は、加えた順に、伸びる配列に入れる
typedef struct {
    char *name;   // 計画の名前（ヒープの領域）
    Stop *stops;  // 行き先の並び（ヒープの領域）
    int length;   // いま入っている行き先の数
    int capacity; // 領域に入る行き先の数（容量）
} Trip;

// 計画の一覧。計画は、加えた順に、伸びる配列に入れる。入っている計画は、一覧が所有する
typedef struct {
    Trip *trips;  // 計画の並び（ヒープの領域）
    int length;   // いま入っている計画の数
    int capacity; // 領域に入る計画の数（容量）
    int open;     // 開いている計画の添字。どの計画も開いていなければ -1
} Planner;

// 文字列 text を、ヒープに複製して返す。文字列は、呼び出し元が所有する。
// 領域を確保できなければ NULL を返す
char *copy_text(const char *text);

// 行き先の無い計画を作って返す。name は借りるだけで、複製して持つ。計画は、呼び出し元が
// 所有する。領域を確保できなければ、name メンバーが NULL の計画を返す
Trip new_trip(const char *name);

// from と同じ行き先を持つ、名前が name の計画を作って返す。from と name は借りるだけ。計画は、
// 呼び出し元が所有する。領域を確保できなければ、name メンバーが NULL の計画を返す
Trip copy_trip(const Trip *from, const char *name);

// 計画が所有する領域を、すべて解放する。trip は、領域を持たない空の計画になる
void free_trip(Trip *trip);

// 計画の最後に、行き先を 1 つ加える。place は借りるだけで、複製して持つ。
// 領域を確保できなければ、行き先を加えずに false を返す
bool add_stop(Trip *trip, const char *place, int nights);

// 計画の泊数の合計を返す。計画は借りるだけ
int count_nights(const Trip *trip);

// 名前が name の計画の添字を返す。無ければ -1 を返す
int find_trip(const Planner *planner, const char *name);

// 一覧の最後に計画を加えて、true を返す。計画は、一覧が所有する。
// 領域を確保できなければ false を返す。計画は、呼び出し元が所有したままになる
bool add_trip(Planner *planner, Trip trip);

// trips[index] の計画を一覧から取り除いて解放し、後ろの計画を 1 つずつ前に詰める。開いている
// 計画を取り除いたら、どの計画も開いていない状態にする。それ以外なら、開いている計画は同じまま
void remove_trip(Planner *planner, int index);

// すべての計画と、開いている計画の名前を出力する。一覧は借りるだけ
void print_planner(const Planner *planner);

// 一覧が所有する領域を、計画も含めて、すべて解放する
void free_planner(Planner *planner);

int main(void) {
    Planner planner = {NULL, 0, 0, -1};
    int operation = 0; // 操作の番号
    bool ok = true;    // 領域を確保できなかったら false
    while (ok && scanf("%d", &operation) == 1) {
        char name[21] = ""; // 計画か場所の名前
        if (operation == 1 || operation == 4) {
            scanf("%20s", name);
            Trip trip = {NULL, NULL, 0, 0};
            if (operation == 1) {
                trip = new_trip(name);
            } else {
                trip = copy_trip(&planner.trips[planner.open], name);
            }
            if (trip.name == NULL) {
                ok = false;
            } else if (find_trip(&planner, name) != -1) {
                printf("%s はもうあります\n", name);
                free_trip(&trip); // 一覧に加えなかった計画は、main が所有したまま
            } else if (!add_trip(&planner, trip)) {
                free_trip(&trip);
                ok = false;
            } else if (operation == 1) {
                planner.open = planner.length - 1;
            }
        } else if (operation == 2) {
            int nights = 0;
            scanf("%20s %d", name, &nights);
            ok = add_stop(&planner.trips[planner.open], name, nights);
        } else if (operation == 3) {
            scanf("%20s", name);
            planner.open = find_trip(&planner, name);
        } else if (operation == 5) {
            scanf("%20s", name);
            int index = find_trip(&planner, name);
            const Trip *from = &planner.trips[index];
            for (int i = 0; ok && i < from->length; i++) {
                ok = add_stop(&planner.trips[planner.open], from->stops[i].place,
                              from->stops[i].nights);
            }
            remove_trip(&planner, index); // 行き先は複製したので、元の計画はまるごと解放する
        } else if (operation == 6) {
            scanf("%20s", name);
            int index = find_trip(&planner, name);
            int nights = count_nights(&planner.trips[index]); // 解放する前に数えておく
            remove_trip(&planner, index);
            printf("%s (%d 泊) を取りやめました\n", name, nights);
        } else {
            print_planner(&planner);
        }
    }
    free_planner(&planner);
    if (!ok) {
        printf("メモリを確保できません\n");
        return 1;
    }
    return 0;
}

char *copy_text(const char *text) {
    char *copy = malloc(strlen(text) + 1);
    if (copy == NULL) {
        return NULL;
    }
    strcpy(copy, text);
    return copy;
}

Trip new_trip(const char *name) {
    Trip trip = {copy_text(name), NULL, 0, 0};
    return trip;
}

Trip copy_trip(const Trip *from, const char *name) {
    Trip trip = new_trip(name);
    if (trip.name == NULL) {
        return trip;
    }
    for (int i = 0; i < from->length; i++) {
        if (!add_stop(&trip, from->stops[i].place, from->stops[i].nights)) {
            free_trip(&trip); // 途中まで複製した分を解放する。name メンバーは NULL になる
            return trip;
        }
    }
    return trip;
}

void free_trip(Trip *trip) {
    for (int i = 0; i < trip->length; i++) {
        free(trip->stops[i].place);
    }
    free(trip->stops);
    free(trip->name);
    trip->name = NULL;
    trip->stops = NULL;
    trip->length = 0;
    trip->capacity = 0;
}

bool add_stop(Trip *trip, const char *place, int nights) {
    if (trip->length == trip->capacity) {
        int capacity = trip->capacity * 2;
        if (capacity == 0) {
            capacity = 2;
        }
        Stop *stops = realloc(trip->stops, capacity * sizeof(Stop));
        if (stops == NULL) {
            return false;
        }
        trip->stops = stops;
        trip->capacity = capacity;
    }
    char *copy = copy_text(place);
    if (copy == NULL) {
        return false;
    }
    trip->stops[trip->length].place = copy;
    trip->stops[trip->length].nights = nights;
    trip->length++;
    return true;
}

int count_nights(const Trip *trip) {
    int total = 0;
    for (int i = 0; i < trip->length; i++) {
        total += trip->stops[i].nights;
    }
    return total;
}

int find_trip(const Planner *planner, const char *name) {
    for (int i = 0; i < planner->length; i++) {
        if (strcmp(planner->trips[i].name, name) == 0) {
            return i;
        }
    }
    return -1;
}

bool add_trip(Planner *planner, Trip trip) {
    if (planner->length == planner->capacity) {
        int capacity = planner->capacity * 2;
        if (capacity == 0) {
            capacity = 2;
        }
        Trip *trips = realloc(planner->trips, capacity * sizeof(Trip));
        if (trips == NULL) {
            return false;
        }
        planner->trips = trips;
        planner->capacity = capacity;
    }
    planner->trips[planner->length] = trip;
    planner->length++;
    return true;
}

void remove_trip(Planner *planner, int index) {
    free_trip(&planner->trips[index]);
    for (int i = index; i < planner->length - 1; i++) {
        planner->trips[i] = planner->trips[i + 1];
    }
    planner->length--;
    if (planner->open == index) {
        planner->open = -1;
    } else if (planner->open > index) {
        planner->open--; // 開いている計画も、1 つ前に詰めた
    }
}

void print_planner(const Planner *planner) {
    for (int i = 0; i < planner->length; i++) {
        const Trip *trip = &planner->trips[i];
        printf("%s %d 泊:", trip->name, count_nights(trip));
        for (int j = 0; j < trip->length; j++) {
            printf(" %s(%d)", trip->stops[j].place, trip->stops[j].nights);
        }
        printf("\n");
    }
    if (planner->open == -1) {
        printf("開いている計画: なし\n");
    } else {
        printf("開いている計画: %s\n", planner->trips[planner->open].name);
    }
}

void free_planner(Planner *planner) {
    for (int i = 0; i < planner->length; i++) {
        free_trip(&planner->trips[i]);
    }
    free(planner->trips);
}
```

## ポイント

- **所有者をいつも 1 つにする**: `add_trip` が `true` を返したら、計画は一覧が所有します。`false` のときや、同じ名前があって加える前にやめたときは、`main` が所有したままなので、`main` が解放します。
- **`add_trip` に構造体を渡すのも浅いコピー**: `planner->trips[planner->length] = trip;` は、ポインタのメンバーのアドレスだけをコピーします。渡した後は、`main` の `trip` をもう使わないので、問題になりません。`copy_trip` の浅いコピーが誤りなのは、元の計画も使い続けるからです。
- **壊す関数を 1 つにする**: 計画の解放は、いつも `free_trip` で行います。`remove_trip` だけ別に書くと、2 段目（場所の名前）の解放が漏れます。`free(NULL)` は何もしないので、行き先の無い計画（`stops` が `NULL`）も、そのまま渡せます。
- **添字は、並びが広がっても使えるが、要素を取り除くとずれる**: 開いている計画より前を取り除いたら、添字を 1 つ減らします。
- **`from` のポインタを使ってよい理由**: 操作 `5` の `from` は、計画の並びの中を指しています。`add_stop` が広げるのは行き先の並びで、計画の並びは広がらないので、`from` は有効なままです。`remove_trip` を呼び出した後は、`from` を使いません。
- **メモリの検査を通っても、正しいとは限らない**: 添字のずれと、詰めた後の場所を読む誤りは、有効な場所を読むので、メモリの検査は何も報告しません。出力を自分で確かめます。逆に、出力が正しくても、解放漏れは残りえます。

## よくある間違い

次の例は、どれもビルドの警告が出ません。行番号は、そのように変えたコードのものです。「実行」の結果は、この環境のある 1 回のもので、環境や実行のたびに変わることがあります。

### 開いている計画を、ポインタのまま覚える

初期コードの誤りのうち、開いている計画をポインタ `open` で覚えるところだけを残した場合です。

2 件目のテストケースの入力では、「実行」で計画の行が 1 行も出力されず、`シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）` と表示されました。提出すると「解放後の使用（main.c:174）」になり、次の行で終わる報告が出ます。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:174 in add_stop
```

174 行目は、`add_stop` の、長さと容量を比べる行です。その領域を解放したのは、`add_trip` の `realloc`（219 行目）です。`open` が並びの中を指したまま、操作 `4` で計画を加えて並びが広がると、`open` は無効になります。

「例」の入力では、「実行」も「提出」も通ります。

### 添字に変えて、取り除いた後に直さない

模範解答の `remove_trip` の `else if` を書かず、次のようにした場合です。

```c
    if (planner->open == index) {
        planner->open = -1;
    }
```

4 件目のテストケースの入力では、1 回目の操作 `7` の最後の行が `開いている計画: d` になります（正しくは `c`）。次の行き先が `d` に加わり、その後で `d (5 泊) を取りやめました` と出力されます。メモリの検査は何も報告しないので、提出の結果は不正解としか出ません。

「例」の入力では通ります。詰めた後の、使わなくなった場所に前の中身が残っていて、たまたま正しく見えるからです。

### 同じ名前のとき、作った計画を解放しない

模範解答の 86 行目の `free_trip(&trip);` を消した場合です。

3 件目のテストケースの入力では、出力は正しいのに、提出すると「メモリリーク」になり、次の報告が出ます。

```
解放されていない領域が 7 件あります（合計 117 バイト）。
```

内訳は、名前だけの計画 2 つ分の名前（9 バイトずつ）と、行き先が 3 つある計画の複製（名前が 9 バイト、行き先の並びが 64 バイト、場所の名前が 9・9・8 バイト）です。大きさは、この環境でのものです。「例」では名前が重ならないので、この誤りは見つかりません。

### 詰める繰り返しが 1 回多い

模範解答の 227 行目の条件を、次のようにした場合です。

```c
    for (int i = index; i < planner->length; i++) {
```

4 件目のテストケースの入力では、「実行」の出力は正しいのに、提出すると「範囲外アクセス（main.c:228）」になり、次の行で終わる報告が出ます。

```
SUMMARY: AddressSanitizer: heap-buffer-overflow main.c:228 in remove_trip
```

並びがいっぱいのときに、最後の要素の次を読むからです。並びに空きがあるとき（「例」の入力）は、報告されません。

### 行き先を移した後、元の計画から手放さない

「別の書き方」の `move_stops` で、`from->length = 0;` の行を消して、空の行にした場合です。

```c
    for (int i = 0; i < from->length; i++) {
        to->stops[to->length] = from->stops[i];
        to->length++;
    }

    return true;
```

「例」の入力の「実行」のある 1 回では、場所の名前が消えた `tokai 4 泊: nagoya(1) (2) (1)` という行が出力され、`free` のエラー（`malloc: *** error for object` で始まる文）と、`シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）` が表示されました。

提出すると「解放後の使用（main.c:259）」になり、次の行で終わる報告が出ます（行番号は、`move_stops` を `main` の前に書いたコードのものです）。

```
SUMMARY: AddressSanitizer: heap-use-after-free main.c:259 in print_planner
```

259 行目は、`print_planner` の、場所の名前を出力する行です。場所の名前は、`remove_trip` から呼び出された `free_trip` が、元の計画のものとして解放しています。

### 取り除いた後に、計画を読む

操作 `6` を、次のように書いた場合です（初期コードと同じ書き方です）。

```c
            const Trip *trip = &planner.trips[index];
            remove_trip(&planner, index);
            printf("%s (%d 泊) を取りやめました\n", trip->name, count_nights(trip));
```

「例」の入力では、`spring (3 泊)` ではなく `tokai (4 泊) を取りやめました` と出力されます。`trip` が指す場所には、隣の計画が詰められているからです。計画の並びの領域は解放していないので、メモリの検査は何も報告しません。

4 件目のテストケースのように、一覧の最後の計画を取り除くと、詰める計画がありません。ある 1 回では、`free_trip` が空にした計画を読んで、`(null) (0 泊) を取りやめました` になりました。`NULL` を `%s` で出力するのは未定義動作なので、この表示になるとは限りません。

## 別の書き方

次の書き方でも正解になります。

### 行き先の所有を渡す

操作 `5` で、場所の名前を複製せず、行き先の所有を `from` から開いている計画に渡すこともできます。

```c
// from の行き先を、すべて to の最後に移す。移した行き先は to が所有する。
// 領域を確保できなければ、何も変えずに false を返す
bool move_stops(Trip *to, Trip *from) {
    int length = to->length + from->length;
    if (length > to->capacity) {
        Stop *stops = realloc(to->stops, length * sizeof(Stop));
        if (stops == NULL) {
            return false;
        }
        to->stops = stops;
        to->capacity = length;
    }
    for (int i = 0; i < from->length; i++) {
        to->stops[to->length] = from->stops[i];
        to->length++;
    }
    from->length = 0; // 行き先は to が所有するので、from からは手放す
    return true;
}
```

操作 `5` では、次のように使います。

```c
            ok = move_stops(&planner.trips[planner.open], &planner.trips[index]);
            remove_trip(&planner, index);
```

鍵は `from->length = 0;` です。これで、`remove_trip` が `free_trip` を呼び出しても、渡した場所の名前は解放されず、元の計画の名前と行き先の並びだけが解放されます。

### 操作 6 で、出力してから取り除く

泊数の合計を変数に取っておく代わりに、取り除く前に出力することもできます。

```c
            const Trip *trip = &planner.trips[index];
            printf("%s (%d 泊) を取りやめました\n", trip->name, count_nights(trip));
            remove_trip(&planner, index);
```

### 開いている計画を、ポインタのまま持つ

`add_trip` と `remove_trip` の中で、並びを広げる前や詰める前に、開いている計画の添字を求めておき、後でその添字からポインタを入れ直せば、ポインタのまま持つこともできます。添字は、`realloc` を呼び出す前に求めます。`realloc` が成功した後の古いポインタは無効なので、そこから添字を計算してはいけません。
