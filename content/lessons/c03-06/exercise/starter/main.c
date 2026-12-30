// TODO: プログラムの誤りをすべて直して、どんな入力でも、開いているタブと、
//       表示中のタブが、正しく出力されるようにする
// TODO: 出力は、次の形にする（題名と数は、入力によって変わる）
// 開いた元のタブはありません
// 1: home (元: なし, 開いた数: 2)
// 2: news (元: home, 開いた数: 0)
// 3: mail (元: home, 開いた数: 0)
// 表示中: home (開いた数: 2)
// タブはありません
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ブラウザのタブ 1 つ分
typedef struct Tab {
    char title[16];     // 題名
    int opened;         // このタブから開いたタブの数
    struct Tab *opener; // 開いた元のタブ。無ければ NULL
} Tab;

// ブラウザ。タブは、開いた順に、伸びる配列に入れる
// 変更不可: タブは、1 つの伸びる配列に入れたままにする（メンバーは変えてよい）
typedef struct {
    Tab *tabs;    // タブの並び
    int length;   // いま開いているタブの数
    int capacity; // 領域に入るタブの数（容量）
    Tab *current; // 表示中のタブ。タブが 1 つも無ければ NULL
} Browser;

bool grow(Browser *browser);
bool open_tab(Browser *browser, const char *title);
void print_browser(const Browser *browser);

int main(void) {
    Browser browser = {NULL, 0, 0, NULL};
    int operation = 0; // 操作の番号
    while (scanf("%d", &operation) == 1) {
        bool ok = true;
        if (operation == 1) {
            char title[16] = "";
            scanf("%15s", title);
            ok = open_tab(&browser, title);
        } else if (operation == 2) {
            ok = open_tab(&browser, browser.current->title);
        } else if (operation == 3) {
            int number = 0; // タブの番号（1 から）
            scanf("%d", &number);
            browser.current = &browser.tabs[number - 1];
        } else if (operation == 4) {
            if (browser.current->opener == NULL) {
                printf("開いた元のタブはありません\n");
            } else {
                browser.current = browser.current->opener;
            }
        } else {
            print_browser(&browser);
        }
        if (!ok) {
            printf("メモリを確保できません\n");
            free(browser.tabs);
            return 1;
        }
    }
    free(browser.tabs);
    return 0;
}

// タブの領域を広げる。広げられなければ false を返す
// 変更不可: 容量の増やし方（2、4、8 と 2 倍ずつ）は変えない
bool grow(Browser *browser) {
    int n = browser->capacity * 2;
    if (n == 0) {
        n = 2;
    }
    Tab *p = realloc(browser->tabs, n * sizeof(Tab));
    if (p == NULL) {
        return false;
    }
    browser->tabs = p;
    browser->capacity = n;
    return true;
}

// 題名が title のタブを、表示中のタブから開いて、末尾に加える。表示中のタブは変えない。
// ただし、最初のタブは、開いた元のタブが無く、そのまま表示中になる。
// 領域を広げられなければ false を返す
bool open_tab(Browser *browser, const char *title) {
    if (browser->length == browser->capacity) {
        if (!grow(browser)) {
            return false;
        }
    }
    Tab *tab = &browser->tabs[browser->length];
    strcpy(tab->title, title);
    tab->opened = 0;
    tab->opener = browser->current;
    browser->length++;
    if (browser->current == NULL) {
        browser->current = tab;
    } else {
        browser->current->opened++;
    }
    return true;
}

// すべてのタブを、開いた順に 1 行ずつ出力してから、表示中のタブを出力する
void print_browser(const Browser *browser) {
    if (browser->length == 0) {
        printf("タブはありません\n");
        return;
    }
    for (int i = 0; i < browser->length; i++) {
        const Tab *tab = &browser->tabs[i];
        printf("%d: %s ", i + 1, tab->title);
        if (tab->opener == NULL) {
            printf("(元: なし, 開いた数: %d)\n", tab->opened);
        } else {
            printf("(元: %s, 開いた数: %d)\n", tab->opener->title, tab->opened);
        }
    }
    printf("表示中: %s (開いた数: %d)\n", browser->current->title,
           browser->current->opened);
}
