const DAY = 86_400_000;

// No update for more than `days` days.
const isStale = (updatedAt: string, days: number, now: number) => now - Date.parse(updatedAt) > days * DAY;

// "untouched since Oct", with the year when it is not this one.
function untouched(updatedAt: string, now: number) {
  const at = new Date(updatedAt);
  const month = at.toLocaleDateString("en-US", { month: "short" });
  return `untouched since ${month}${at.getFullYear() === new Date(now).getFullYear() ? "" : ` ${at.getFullYear()}`}`;
}

export { isStale, untouched };
