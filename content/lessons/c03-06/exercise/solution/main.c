// ブラウザのタブを管理する。タブは、アドレスではなく、何番目かを表す添字で覚える
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ブラウザのタブ 1 つ分
typedef struct {
    char title[16]; // 題名
    int opened;     // このタブから開いたタブの数
    int opener;     // 開いた元のタブの添字。無ければ -1
} Tab;

// ブラウザ。タブは、開いた順に、伸びる配列に入れる
typedef struct {
    Tab *tabs;    // タブの並び
    int length;   // いま開いているタブの数
    int capacity; // 領域に入るタブの数（容量）
    int current;  // 表示中のタブの添字。タブが 1 つも無ければ -1
} Browser;

bool grow(Browser *browser);
bool open_tab(Browser *browser, const char *title);
void print_browser(const Browser *browser);

int main(void) {
    Browser browser = {NULL, 0, 0, -1};
    int operation = 0; // 操作の番号
    while (scanf("%d", &operation) == 1) {
        bool ok = true;
        if (operation == 1) {
            char title[16] = "";
            scanf("%15s", title);
            ok = open_tab(&browser, title);
        } else if (operation == 2) {
            ok = open_tab(&browser, browser.tabs[browser.current].title);
        } else if (operation == 3) {
            int number = 0; // タブの番号（1 から）
            scanf("%d", &number);
            browser.current = number - 1;
        } else if (operation == 4) {
            int opener = browser.tabs[browser.current].opener;
            if (opener == -1) {
                printf("開いた元のタブはありません\n");
            } else {
                browser.current = opener;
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
    // title は、広げる領域の中を指していることがある。広げる前に、題名を写しておく
    Tab tab = {"", 0, browser->current};
    strcpy(tab.title, title);
    if (browser->length == browser->capacity) {
        if (!grow(browser)) {
            return false;
        }
    }
    browser->tabs[browser->length] = tab;
    browser->length++;
    if (browser->current == -1) {
        browser->current = 0;
    } else {
        browser->tabs[browser->current].opened++;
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
        if (tab->opener == -1) {
            printf("(元: なし, 開いた数: %d)\n", tab->opened);
        } else {
            printf("(元: %s, 開いた数: %d)\n", browser->tabs[tab->opener].title,
                   tab->opened);
        }
    }
    const Tab *current = &browser->tabs[browser->current];
    printf("表示中: %s (開いた数: %d)\n", current->title, current->opened);
}
