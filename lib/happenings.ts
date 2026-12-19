// What can happen to one of your own pull requests that a rule may tell you about. Its own file, free of the
// database, so the form in the browser can list them.
const happenings = ["approved", "changes", "commented", "ready", "failing", "conflict"] as const;
type Happening = (typeof happenings)[number];
// Until you have a rule for your own pull requests: the reviews, and when one is ready to merge.
const usual: Happening[] = ["approved", "changes", "commented", "ready"];

export { happenings, usual };
export type { Happening };
