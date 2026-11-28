#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct {
    char *name;
    int points;
} Profile;

/* name を複製して Profile を作る。複製した name は Profile が持ち、destroy_profile で解放する。 */
Profile make_profile(const char *name, int points) {
    Profile p;
    p.name = malloc(strlen(name) + 1);
    if (p.name == NULL) {
        exit(1);
    }
    strcpy(p.name, name);
    p.points = points;
    return p;
}

/* Profile が持つ name を解放する。 */
void destroy_profile(Profile *p) {
    free(p->name);
    p->name = NULL;
}

/* src と同じ内容の、別の Profile を返す。 */
Profile copy_profile(const Profile *src) {
    Profile copy;
    copy.name = malloc(strlen(src->name) + 1);
    if (copy.name == NULL) {
        exit(1);
    }
    strcpy(copy.name, src->name);
    copy.points = src->points;
    return copy;
}

int main(void) {
    int n;
    if (scanf("%d", &n) != 1 || n < 1) {
        return 1;
    }

    Profile *originals = malloc(n * sizeof(Profile));
    Profile *backups = malloc(n * sizeof(Profile));
    if (originals == NULL || backups == NULL) {
        return 1;
    }

    for (int i = 0; i < n; i++) {
        char name[16];
        int points;
        if (scanf("%15s %d", name, &points) != 2) {
            return 1;
        }
        originals[i] = make_profile(name, points);
        backups[i] = copy_profile(&originals[i]);
    }

    /* 元の Profile は、バックアップを作ったら不要になる。 */
    for (int i = 0; i < n; i++) {
        destroy_profile(&originals[i]);
    }
    free(originals);

    int total = 0;
    for (int i = 0; i < n; i++) {
        printf("%s: %d\n", backups[i].name, backups[i].points);
        total += backups[i].points;
    }
    printf("total: %d\n", total);

    for (int i = 0; i < n; i++) {
        destroy_profile(&backups[i]);
    }
    free(backups);
    return 0;
}
