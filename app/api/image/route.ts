import { GITHUB_IMAGE } from "@/lib/images";
import { token } from "@/lib/github";

// An image of a pull request's description, fetched from GitHub for the page of this app.
export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url") ?? "";
  if (process.env.AUTH_GITHUB_ID || request.headers.get("sec-fetch-site") !== "same-origin" || !GITHUB_IMAGE.test(url))
    return new Response(null, { status: 403 });
  // A file in a repository, private ones too, is read from raw.githubusercontent.com with the token.
  const file = url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:blob|raw)\/([^?#]+)/);
  const from = file ? `https://raw.githubusercontent.com/${file[1]}/${file[2]}` : url;
  const signed = new URL(from).hostname.endsWith("user-images.githubusercontent.com");
  const personal = token();
  let answer = await fetch(from, {
    headers: personal && !signed ? { authorization: `Bearer ${personal}` } : {},
    redirect: "manual",
  });
  // A pasted image answers with a signed address elsewhere, which must not get the token.
  const next = answer.headers.get("location");
  if (answer.status >= 300 && answer.status < 400 && next?.startsWith("https://")) answer = await fetch(next);
  const type = answer.headers.get("content-type") ?? "";
  if (!answer.ok || !type.startsWith("image/")) return new Response(null, { status: 404 });
  const body = await answer.arrayBuffer();
  if (body.byteLength > 20_000_000) return new Response(null, { status: 413 });
  return new Response(body, {
    headers: {
      "content-type": type,
      "cache-control": "private, max-age=86400",
      // An SVG opened on its own would run its scripts as this app.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });
}
