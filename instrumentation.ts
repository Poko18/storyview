// Runs once when the server starts: from then on the app watches GitHub for requests to review.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Older versions have no node:sqlite and would fail on the first page with a message about a missing module.
    const [major, minor] = process.versions.node.split(".").map(Number);
    if (major < 22 || (major === 22 && minor < 18)) {
      throw new Error(`Storyview needs Node.js 22.18 or newer, you have ${process.versions.node}.`);
    }
    (await import("@/lib/watch")).watch();
  }
}
