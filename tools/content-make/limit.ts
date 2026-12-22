// Claude の 5 時間の利用の制限で止まったことを見分け、いつやり直すかを決める部分。
// `claude -p` は、制限に達すると「You've hit your 5-hour limit · resets 12:10am (Asia/Tokyo)」のような文を返して失敗する。
// 週や月の制限は、長く待つことになるので、ここでは扱わない（これまでどおり、スクリプトが止まる）。
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// 解除の時刻ちょうどでは、まだ解除されていないことがあるので、少し待ってからやり直す。
const MARGIN = MINUTE;
// 解除の時刻が読めないときと、過ぎてもまだ制限中のときに、やり直すまでの間隔。
const RETRY_INTERVAL = 5 * MINUTE;

export function isFiveHourLimit(text: string): boolean {
  return /^You['’]ve hit your (5-hour|session) limit/i.test(text.trim());
}

// 文に書かれた解除の時刻（「2am」「12:10am」と、括弧の中のタイムゾーン）が、now の後に最初に来るとき。
// 読めないときは undefined を返す。
function nextReset(text: string, now: number): number | undefined {
  const found =
    /resets (\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s*\(([^)]+)\))?/i.exec(text);
  if (!found) return undefined;
  const hour =
    (Number(found[1]) % 12) + (found[3].toLowerCase() === "pm" ? 12 : 0);
  const wanted = `${String(hour).padStart(2, "0")}:${found[2] ?? "00"}`;
  let clock: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: found[4],
    });
  } catch {
    return undefined;
  }
  const start = Math.floor(now / MINUTE) * MINUTE;
  for (let time = start; time <= start + 24 * HOUR; time += MINUTE) {
    if (clock.format(time) === wanted) return time;
  }
  return undefined;
}

// 制限で止まった呼び出しを、いつやり直すか。
export function retryTime(text: string, now: number): number {
  const reset = nextReset(text, now);
  // 制限は 5 時間なので、次に来るのがそれより先なら、書かれた時刻はもう過ぎている。
  if (reset === undefined || reset - now > 5 * HOUR + RETRY_INTERVAL) {
    return now + RETRY_INTERVAL;
  }
  return reset + MARGIN;
}
