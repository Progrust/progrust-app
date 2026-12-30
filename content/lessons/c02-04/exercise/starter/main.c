// TODO: 途中まで書かれた部分の誤りを直し、足りない処理を書いて、
//       曲ごとの再生回数と、その合計を、3 桁ごとに , で区切って出力するようにする
// TODO: 出力は、次の形にする（数は、入力によって変わる）
// 1 曲目: 先月       9,870 回, 今月      12,345 回
// 2 曲目: 先月         805 回, 今月          60 回
// 合計: 先月      10,675 回, 今月      12,405 回
#include <stdio.h>
#include <string.h>

const char *number_text(int value);
int write_number(char *to, int value);
char digit_char(int digit);
void print_counts(const char *last, const char *now);

int main(void) {
    int last_total = 0; // 先月の合計
    int now_total = 0;  // 今月の合計

    int number = 0; // 何曲目か
    int last = 0;   // 先月の再生回数
    int now = 0;    // 今月の再生回数
    while (scanf("%d %d", &last, &now) == 2) {
        number++;
        last_total = last_total + last;
        now_total = now_total + now;

        const char *last_text = number_text(last);
        const char *now_text = number_text(now);
        printf("%d 曲目: ", number);
        print_counts(last_text, now_text);
    }

    const char *last_text = number_text(last_total);
    const char *now_text = number_text(now_total);
    printf("合計: ");
    print_counts(last_text, now_text);
    return 0;
}

// value を、3 桁ごとに , で区切った文字列にする
const char *number_text(int value) {
    char text[12] = ""; // 999,999,999 と '\0' が入る大きさ
    int length = write_number(text, value);
    text[length] = '\0';
    return text;
}

// value を、上の桁から to に書き込み、書き込んだ文字数を返す
// 変更不可: 再帰のままにする（引数と戻り値は変えてよい）
int write_number(char *to, int value) {
    int count = write_number(to, value / 10); // 書き込んだ文字数
    to[count] = digit_char(value % 10);
    // TODO: 3 桁ごとに , で区切る
    return count + 1;
}

// 0〜9 の整数 digit を、文字の '0'〜'9' に変えて返す
// 変更不可: この関数は変えない
char digit_char(int digit) {
    return '0' + digit; // '0' から '9' までの文字の値は、1 ずつ増える
}

// 先月と今月の再生回数を、右にそろえて出力する
// 変更不可: この関数は変えない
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
