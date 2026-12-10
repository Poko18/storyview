// Numbers and times as the pages show them, on the server and in the browser.
const relative = new Intl.RelativeTimeFormat("en-US", { style: "narrow" });

// "5m ago", "3h ago", "2d ago".
const elapsed = (seconds: number) =>
  seconds < 3600
    ? relative.format(-Math.max(1, Math.round(seconds / 60)), "minute")
    : seconds < 86_400
      ? relative.format(-Math.round(seconds / 3600), "hour")
      : relative.format(-Math.round(seconds / 86_400), "day");
const count = (value: number) => value.toLocaleString("en-US");
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export { count, elapsed, sum };
