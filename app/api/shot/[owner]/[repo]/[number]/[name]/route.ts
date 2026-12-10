import { readFile } from "node:fs/promises";
import path from "node:path";
import { imageHeaders, SHOT } from "@/lib/images";
import { shotsDir } from "@/lib/review";

const types: Record<string, string> = { png: "png", jpg: "jpeg", jpeg: "jpeg", webp: "webp", gif: "gif" };

// A screenshot the agent took for a review, for the page of this app.
export async function GET(request: Request, { params }: { params: Promise<Record<string, string>> }) {
  const { owner, repo, number, name } = await params;
  const shot = `shots/${name}`.match(SHOT);
  const named = [owner, repo].every((part) => /^[\w.-]+$/.test(part) && !part.startsWith(".")) && /^\d+$/.test(number);
  if (process.env.AUTH_GITHUB_ID || request.headers.get("sec-fetch-site") !== "same-origin" || !shot || !named)
    return new Response(null, { status: 403 });
  const file = path.join(shotsDir({ owner, repository: repo, number: Number(number) }), shot[1]);
  const body = await readFile(file).catch(() => undefined);
  return body
    ? new Response(body, { headers: imageHeaders(`image/${types[shot[2].toLowerCase()]}`) })
    : new Response(null, { status: 404 });
}
