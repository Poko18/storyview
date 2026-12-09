import { listen } from "@/lib/agent";

// What the agent's terminal shows, as it is drawn. Typing goes through a Server Action, which Next
// checks for its origin. This only reads, and only for the page of this app.
export async function GET(request: Request, { params }: { params: Promise<Record<string, string>> }) {
  const { owner, repo, number } = await params;
  // With sign-in through a GitHub App the visitor is someone else, and the terminal is on your machine.
  if (process.env.AUTH_GITHUB_ID || request.headers.get("sec-fetch-site") !== "same-origin")
    return new Response(null, { status: 403 });
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      listen(
        { owner, repository: repo, number: Number(number) },
        (text) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(text)}\n\n`)),
        request.signal,
      );
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
