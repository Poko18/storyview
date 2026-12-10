// Where GitHub keeps the images of a description: pasted ones, ones committed to a repository, and the
// signed addresses GitHub renders those as. The app fetches these itself, with your token when GitHub needs
// it, so no other host learns that you opened a page.
const GITHUB_IMAGE =
  /^https:\/\/(github\.com\/(user-attachments\/assets\/[\w-]+|[\w.-]+\/[\w.-]+\/(blob|raw)\/.+)|raw\.githubusercontent\.com\/.+|(private-)?user-images\.githubusercontent\.com\/.+)$/;
// A screenshot the agent took, by its place beside the review: `shots/<name>`.
const SHOT = /^shots\/([\w.-]+\.(png|jpe?g|webp|gif))$/i;

const imageHeaders = (type: string) => ({
  "content-type": type,
  "cache-control": "private, max-age=86400",
  // An SVG opened on its own would run its scripts as this app.
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "x-content-type-options": "nosniff",
});

const shown = (src: string) => (GITHUB_IMAGE.test(src) ? `/api/image?url=${encodeURIComponent(src)}` : undefined);

// An image GitHub keeps, as its bytes and type, or nothing when GitHub has no image there.
async function fetchImage(url: string, token?: string, stop?: AbortSignal) {
  const signal = AbortSignal.any([AbortSignal.timeout(20_000), ...(stop ? [stop] : [])]);
  // A file in a repository, private ones too, is read from raw.githubusercontent.com with the token.
  const file = url.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:blob|raw)\/([^?#]+)/);
  const from = file ? `https://raw.githubusercontent.com/${file[1]}/${file[2]}` : url;
  const signed = new URL(from).hostname.endsWith("user-images.githubusercontent.com");
  let answer = await fetch(from, {
    headers: token && !signed ? { authorization: `Bearer ${token}` } : {},
    redirect: "manual",
    signal,
  });
  // A pasted image answers with a signed address elsewhere, which must not get the token.
  const next = answer.headers.get("location");
  if (answer.status >= 300 && answer.status < 400 && next?.startsWith("https://"))
    answer = await fetch(next, { signal });
  const type = answer.headers.get("content-type") ?? "";
  if (!answer.ok || !type.startsWith("image/")) return undefined;
  const body = await answer.arrayBuffer();
  return body.byteLength > 20_000_000 ? undefined : { type, body };
}

// The images GitHub keeps in a description, in order, with the text that stands for each.
function described(text: string) {
  const found = [...text.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)|<img\b([^>]*)>/g)].map((match) =>
    match[3] === undefined
      ? { src: match[2], alt: match[1] }
      : {
          src: match[3].match(/\bsrc=["']([^"']+)["']/)?.[1] ?? "",
          alt: match[3].match(/\balt=["']([^"']*)["']/)?.[1] ?? "",
        },
  );
  return found.filter(
    (image, index) => GITHUB_IMAGE.test(image.src) && found.findIndex((other) => other.src === image.src) === index,
  );
}

export { GITHUB_IMAGE, SHOT, described, fetchImage, imageHeaders, shown };
