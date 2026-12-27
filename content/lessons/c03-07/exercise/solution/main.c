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
