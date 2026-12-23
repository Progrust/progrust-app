// 押されたボタンのとおりに 3 つのトラックの音量を変えて、最後の音量を出力する
#include <stdio.h>

int main(void) {
    int vocal = 60;  // ボーカルの音量
    int guitar = 45; // ギターの音量
    int drums = 50;  // ドラムの音量

    int *target = NULL; // 調整するトラックの音量を指す。選ばれていなければ NULL
    int *model = NULL;  // 手本のトラックの音量を指す。決まっていなければ NULL
    int button = 0;     // 押されたボタンの番号

    while (scanf("%d", &button) == 1) {
        if (button == 1) {
            target = &vocal;
        } else if (button == 2) {
            target = &guitar;
        } else if (button == 3) {
            target = &drums;
        } else if (target != NULL) {
            // 4〜7 は、調整するトラックが選ばれているときだけ働く
            if (button == 4) {
                *target = *target + 5;
            } else if (button == 5) {
                *target = *target - 5;
            } else if (button == 6) {
                model = target; // アドレスをコピーする（同じトラックを指す）
            } else if (button == 7 && model != NULL) {
                *target = *model; // 音量をコピーする（指す先は変わらない）
            }
        }
    }

    printf("ボーカル: %d\n", vocal);
    printf("ギター: %d\n", guitar);
    printf("ドラム: %d\n", drums);
    if (target != NULL) {
        printf("調整中: %d\n", *target);
    } else {
        printf("調整中: なし\n");
    }
    return 0;
}
