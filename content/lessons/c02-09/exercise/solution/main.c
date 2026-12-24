// テニスコートの予約を、時刻の早い順に並べた連結リストで管理する
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// 予約 1 件分のノード
typedef struct Booking {
    int hour;             // 始まる時刻（時）
    char *name;           // 予約した人の名前（ヒープの領域）
    struct Booking *next; // 次の予約
} Booking;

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
    Booking *prev = NULL; // p の 1 つ前の予約。p が先頭なら NULL
    Booking *p = head;
    while (p != NULL && p->hour < booking->hour) {
        prev = p;
        p = p->next;
    }
    booking->next = p;
    if (prev == NULL) {
        return booking; // 先頭に入ったので、先頭が変わる
    }
    prev->next = booking;
    return head;
}

// 名前が name の予約を、すべて取り消す。取り消した後の先頭の予約を返す
Booking *cancel_bookings(Booking *head, const char *name) {
    Booking *prev = NULL; // p の 1 つ前の、残っている予約。無ければ NULL
    Booking *p = head;
    while (p != NULL) {
        Booking *next = p->next; // p を解放する前に、次の予約を覚えておく
        if (strcmp(p->name, name) != 0) {
            prev = p;
        } else {
            if (prev == NULL) {
                head = next;
            } else {
                prev->next = next;
            }
            free(p->name);
            free(p);
        }
        p = next;
    }
    return head;
}

// 予約の件数を返す
int count_bookings(const Booking *head) {
    int count = 0;
    const Booking *p = head;
    while (p != NULL) {
        count++;
        p = p->next;
    }
    return count;
}

// 予約の件数と、予約ごとの時刻と名前を、1 行で出力する
void print_bookings(const Booking *head) {
    printf("予約 %d 件:", count_bookings(head));
    const Booking *p = head;
    while (p != NULL) {
        printf(" %d時(%s)", p->hour, p->name);
        p = p->next;
    }
    printf("\n");
}

// すべての予約の領域を解放する
void free_bookings(Booking *head) {
    while (head != NULL) {
        Booking *next = head->next;
        free(head->name);
        free(head);
        head = next;
    }
}
