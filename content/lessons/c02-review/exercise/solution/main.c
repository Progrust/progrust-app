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
