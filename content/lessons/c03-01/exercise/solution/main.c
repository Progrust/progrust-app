// 風車ごとの発電量と、合計、点検する風車、報告のない風車の台数を出力する
#include <stdio.h>
#include <stdlib.h>

// 風車 1 台の 1 日の記録
typedef struct {
    int energy;    // 発電量（Wh）
    int last_hour; // 最後の報告の時刻（0 から 23）。報告が 1 回もなければ -1
} Turbine;

// 点検する風車
typedef struct {
    int number; // 風車の番号。点検する風車がなければ 0
    int energy; // その風車の発電量（Wh）
} Target;

long total_energy(const Turbine *turbines, int count);
Target find_target(const Turbine *turbines, int count);

int main(void) {
    int count = 0; // 風車の台数
    scanf("%d", &count);

    Turbine *turbines = malloc(count * sizeof(Turbine));
    if (turbines == NULL) {
        printf("メモリを確保できません\n");
        return 1;
    }
    for (int i = 0; i < count; i++) {
        turbines[i].energy = 0;
        turbines[i].last_hour = -1; // 0 時の報告と区別する
    }

    int number = 0; // 報告した風車の番号
    int hour = 0;   // 報告の時刻
    int energy = 0; // 前の報告からの発電量
    while (scanf("%d %d %d", &number, &hour, &energy) == 3) {
        turbines[number - 1].energy += energy;
        turbines[number - 1].last_hour = hour;
    }

    int missing = 0; // 報告が 1 回もない風車の台数
    for (int i = 0; i < count; i++) {
        if (turbines[i].last_hour == -1) {
            printf("%d 番: 報告なし\n", i + 1);
            missing++;
        } else {
            printf("%d 番: %d Wh（%d 時まで）\n", i + 1, turbines[i].energy, turbines[i].last_hour);
        }
    }

    printf("合計: %ld Wh\n", total_energy(turbines, count));

    Target target = find_target(turbines, count);
    if (target.number == 0) {
        printf("点検: なし\n");
    } else {
        printf("点検: %d 番（%d Wh）\n", target.number, target.energy);
    }

    printf("報告なし: %d 台\n", missing);
    free(turbines);
    return 0;
}

// 全部の風車の発電量の合計を返す
long total_energy(const Turbine *turbines, int count) {
    long total = 0; // int では、合計があふれることがある
    for (int i = 0; i < count; i++) {
        total += turbines[i].energy;
    }
    return total;
}

// 報告のあった風車のうち、発電量がいちばん少ないものを返す。同じ発電量なら、番号の小さいほうを返す
Target find_target(const Turbine *turbines, int count) {
    Target target = {0, 0}; // number が 0 の間は、まだ 1 台も選んでいない
    for (int i = 0; i < count; i++) {
        if (turbines[i].last_hour == -1) {
            continue;
        }
        if (target.number == 0 || turbines[i].energy < target.energy) {
            target.number = i + 1;
            target.energy = turbines[i].energy;
        }
    }
    return target;
}
