// Runs once when the server starts: from then on the app watches GitHub for requests to review.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("@/lib/watch")).watch();
}
