// 曲ごとの再生回数と、その合計を、3 桁ごとに , で区切って出力する
#include <stdio.h>
#include <string.h>

void number_text(char *text, int value);
int write_number(char *to, int value, int place);
char digit_char(int digit);
void print_counts(const char *last, const char *now);

int main(void) {
    char last_text[12] = ""; // 先月の再生回数の文字列（999,999,999 と '\0' が入る大きさ）
    char now_text[12] = "";  // 今月の再生回数の文字列
    int last_total = 0;      // 先月の合計
    int now_total = 0;       // 今月の合計

    int number = 0; // 何曲目か
    int last = 0;   // 先月の再生回数
    int now = 0;    // 今月の再生回数
    while (scanf("%d %d", &last, &now) == 2) {
        number++;
        last_total = last_total + last;
        now_total = now_total + now;

        number_text(last_text, last);
        number_text(now_text, now);
        printf("%d 曲目: ", number);
        print_counts(last_text, now_text);
    }

    number_text(last_text, last_total);
    number_text(now_text, now_total);
    printf("合計: ");
    print_counts(last_text, now_text);
    return 0;
}

// value を、3 桁ごとに , で区切った文字列にして、text に書き込む
// text には、char が 12 個以上入る場所を渡す
void number_text(char *text, int value) {
    int length = write_number(text, value, 0);
    text[length] = '\0';
}

// value を、3 桁ごとに , で区切って to から順に書き込み、書き込んだ文字数を返す
// place は、value の後ろに続く桁の数
int write_number(char *to, int value, int place) {
    int count = 0; // これまでに書き込んだ文字数
    if (value >= 10) {
        count = write_number(to, value / 10, place + 1); // 上の桁を、先に書き込む
    }
    to[count] = digit_char(value % 10);
    count++;
    if (place > 0 && place % 3 == 0) {
        to[count] = ',';
        count++;
    }
    return count;
}

// 0〜9 の整数 digit を、文字の '0'〜'9' に変えて返す
char digit_char(int digit) {
    return '0' + digit; // '0' から '9' までの文字の値は、1 ずつ増える
}

// 先月と今月の再生回数を、右にそろえて出力する
void print_counts(const char *last, const char *now) {
    printf("先月 ");
    for (int i = strlen(last); i < 11; i++) {
        printf(" ");
    }
    printf("%s 回, 今月 ", last);
    for (int i = strlen(now); i < 11; i++) {
        printf(" ");
    }
    printf("%s 回\n", now);
}
