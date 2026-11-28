#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    char *name;
    int points;
} Player;

/* name を複製した名前と points を持つ Player をヒープに作る。確保に失敗したら NULL を返す。 */
Player *make_player(const char *name, int points) {
    Player *player = malloc(sizeof(Player));
    if (player == NULL) {
        return NULL;
    }
    player->name = malloc(strlen(name) + 1);
    if (player->name == NULL) {
        free(player);
        return NULL;
    }
    strcpy(player->name, name);
    player->points = points;
    return player;
}

/* player が持つ名前の領域と、player を解放する。 */
void destroy_player(Player *player) {
    free(player->name);
    free(player);
    /* 解放した領域を指すポインタが残らないように、NULL を入れておく。 */
    player->name = NULL;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1 || n < 1 || n > 5) {
        return 1;
    }

    Player *players[5];
    for (int i = 0; i < n; i++) {
        char name[16];
        int points;
        if (scanf("%15s %d", name, &points) != 2) {
            return 1;
        }
        players[i] = make_player(name, points);
        if (players[i] == NULL) {
            return 1;
        }
    }

    Player *best = players[0];
    for (int i = 0; i < n; i++) {
        printf("%s: %d\n", players[i]->name, players[i]->points);
        if (players[i]->points > best->points) {
            best = players[i];
        }
    }
    printf("best: %s\n", best->name);

    for (int i = 0; i < n; i++) {
        destroy_player(players[i]);
        players[i] = NULL;
    }
    return 0;
}
