// TODO: 操作 5 を書き、ほかのところにある誤りをすべて直して、どんな入力でも、旅行の計画が
//       正しく出力され、確保した領域がすべて解放されるようにする
// TODO: 出力は、次の形にする（名前と泊数は、入力によって変わる）
// kansai はもうあります
// spring (3 泊) を取りやめました
// kansai 3 泊: kyoto(2) nara(1)
// 開いている計画: kansai
// 開いている計画: なし
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 変更不可: ここから main の前までの、宣言の前のコメントにある取り決めは変えない

// 行き先 1 か所分
typedef struct {
    // 変更不可: place は、ヒープの領域に入れる（char の配列に変えない）
    char *place; // 場所の名前（ヒープの領域）
    int nights;  // 泊数
} Stop;

// 旅行の計画 1 つ分。行き先は、加えた順に、伸びる配列に入れる
typedef struct {
    // 変更不可: name は、ヒープの領域に入れる（char の配列に変えない）
    char *name;   // 計画の名前（ヒープの領域）
    // 変更不可: 行き先の並びは、伸びる配列に入れたままにする
    Stop *stops;  // 行き先の並び（ヒープの領域）
    int length;   // いま入っている行き先の数
    int capacity; // 領域に入る行き先の数（容量）
} Trip;

// 計画の一覧。計画は、加えた順に、伸びる配列に入れる。入っている計画は、一覧が所有する
typedef struct {
    // 変更不可: 計画の並びは、伸びる配列に入れたままにする
    Trip *trips;  // 計画の並び（ヒープの領域）
    int length;   // いま入っている計画の数
    int capacity; // 領域に入る計画の数（容量）
    Trip *open;   // 開いている計画。どの計画も開いていなければ NULL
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
    Planner planner = {NULL, 0, 0, NULL};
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
                trip = copy_trip(planner.open, name);
            }
            if (trip.name == NULL) {
                ok = false;
            } else if (find_trip(&planner, name) != -1) {
                printf("%s はもうあります\n", name);
            } else if (!add_trip(&planner, trip)) {
                free_trip(&trip);
                ok = false;
            } else if (operation == 1) {
                planner.open = &planner.trips[planner.length - 1];
            }
        } else if (operation == 2) {
            int nights = 0;
            scanf("%20s %d", name, &nights);
            ok = add_stop(planner.open, name, nights);
        } else if (operation == 3) {
            scanf("%20s", name);
            planner.open = &planner.trips[find_trip(&planner, name)];
        } else if (operation == 5) {
            scanf("%20s", name);
            // TODO: 計画 name の行き先を、順番を変えずに、開いている計画の最後に移して、
            //       計画 name を一覧から無くす
        } else if (operation == 6) {
            scanf("%20s", name);
            int index = find_trip(&planner, name);
            const Trip *trip = &planner.trips[index];
            remove_trip(&planner, index);
            printf("%s (%d 泊) を取りやめました\n", trip->name, count_nights(trip));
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
    Trip trip = *from;
    trip.name = copy_text(name);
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
    Trip *trip = &planner->trips[index];
    if (planner->open == trip) {
        planner->open = NULL;
    }
    free(trip->stops);
    free(trip->name);
    for (int i = index; i < planner->length; i++) {
        planner->trips[i] = planner->trips[i + 1];
    }
    planner->length--;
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
    if (planner->open == NULL) {
        printf("開いている計画: なし\n");
    } else {
        printf("開いている計画: %s\n", planner->open->name);
    }
}

void free_planner(Planner *planner) {
    for (int i = 0; i < planner->length; i++) {
        free_trip(&planner->trips[i]);
    }
    free(planner->trips);
}
