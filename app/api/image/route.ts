import { fetchImage, GITHUB_IMAGE, imageHeaders } from "@/lib/images";
import { token } from "@/lib/github";

// An image of a pull request's description, fetched from GitHub for the page of this app.
export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url") ?? "";
  if (process.env.AUTH_GITHUB_ID || request.headers.get("sec-fetch-site") !== "same-origin" || !GITHUB_IMAGE.test(url))
    return new Response(null, { status: 403 });
  const image = await fetchImage(url, token()).catch(() => undefined);
  return image ? new Response(image.body, { headers: imageHeaders(image.type) }) : new Response(null, { status: 404 });
}
