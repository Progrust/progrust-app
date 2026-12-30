// TODO: 足りない処理を書き、途中まで書かれた部分の誤りを直して、
//       操作のたびに、残っている予約の件数と、時刻の早い順に並べた予約を出力するようにする
// TODO: 出力は、操作のたびに次の形の 1 行にする（数と名前は、入力によって変わる）
// 予約 2 件: 9時(mori) 14時(sato)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 予約 1 件分のノード
// 変更不可: この構造体のメンバーは変えない。予約は、連結リストのまま入れる（配列に入れ替えない）
typedef struct Booking {
    int hour;             // 始まる時刻（時）
    char *name;           // 予約した人の名前（ヒープの領域）
    struct Booking *next; // 次の予約
} Booking;

// 変更不可: 次の 6 つの関数の、引数と戻り値の型は変えない
Booking *make_booking(int hour, const char *name);
Booking *insert_booking(Booking *head, Booking *booking);
Booking *cancel_bookings(Booking *head, const char *name);
int count_bookings(const Booking *head);
void print_bookings(const Booking *head);
void free_bookings(Booking *head);

int main(void) {
    Booking *head = NULL; // 先頭の予約。1 件も無ければ NULL
    int operation = 0;    // 操作の番号
    while (scanf("%d", &operation) == 1) {
        int hour = 0;
        char name[21] = "";
        if (operation == 1) {
            scanf("%d %20s", &hour, name);
            Booking *booking = make_booking(hour, name);
            if (booking == NULL) {
                printf("メモリを確保できません\n");
                free_bookings(head);
                return 1;
            }
            head = insert_booking(head, booking);
        } else {
            scanf("%20s", name);
            head = cancel_bookings(head, name);
        }
        print_bookings(head);
    }
    free_bookings(head);
    return 0;
}

// 予約のノードを 1 つ作って返す。領域を確保できなければ NULL を返す
Booking *make_booking(int hour, const char *name) {
    Booking *booking = malloc(sizeof(Booking));
    if (booking == NULL) {
        return NULL;
    }
    booking->name = malloc(strlen(name) + 1);
    if (booking->name == NULL) {
        free(booking);
        return NULL;
    }
    strcpy(booking->name, name);
    booking->hour = hour;
    booking->next = NULL;
    return booking;
}

// 予約を、時刻の早い順になるようにつなぐ。つないだ後の先頭の予約を返す
Booking *insert_booking(Booking *head, Booking *booking) {
    // TODO: どの順に加えても、時刻の早い順に並ぶようにする
    booking->next = head;
    return booking;
}

// 名前が name の予約を、すべて取り消す。取り消した後の先頭の予約を返す
Booking *cancel_bookings(Booking *head, const char *name) {
    // TODO: 名前が name の予約を、すべて取り除く
    return head;
}

// 予約の件数を返す
int count_bookings(const Booking *head) {
    // TODO: 予約の件数を返す
    return 0;
}

// 予約の件数と、予約ごとの時刻と名前を、1 行で出力する
void print_bookings(const Booking *head) {
    printf("予約 %d 件:", count_bookings(head));
    const Booking *p = head;
    while (p->next != NULL) {
        printf(" %d時(%s)", p->hour, p->name);
        p = p->next;
    }
    printf("\n");
}

// すべての予約の領域を解放する
void free_bookings(Booking *head) {
    Booking *p = head;
    while (p != NULL) {
        free(p);
        p = p->next;
    }
}
