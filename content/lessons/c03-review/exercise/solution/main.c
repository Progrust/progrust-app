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
