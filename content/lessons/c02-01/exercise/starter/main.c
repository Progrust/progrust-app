// TODO: 足りない部分を書き、途中まで書かれた部分の誤りも直して、
//       ボタンを押し終えた後の音量を出力するようにする
// TODO: 出力は、次の形にする（内容は、入力によって変わる）
// ボーカル: 65
// ギター: 70
// ドラム: 50
// 調整中: 70
// （調整するトラックが選ばれていないときは、最後の行を「調整中: なし」にする）
#include <stdio.h>

int main(void) {
    int vocal = 60;  // ボーカルの音量
    int guitar = 45; // ギターの音量
    int drums = 50;  // ドラムの音量

    // 変更不可: target と model は、ポインタのまま使う（int などに変えない）
    int *target = NULL; // 調整するトラックの音量を指す。選ばれていなければ NULL
    int *model = NULL;  // 手本のトラックの音量を指す。決まっていなければ NULL
    int button = 0;     // 押されたボタンの番号

    while (scanf("%d", &button) == 1) {
        if (button == 7) {
            target = model;
        }
        // TODO: 1〜6 のボタンも働くようにする
    }

    printf("ボーカル: %d\n", vocal);
    printf("ギター: %d\n", guitar);
    printf("ドラム: %d\n", drums);
    printf("調整中: %d\n", *target);
    return 0;
}
