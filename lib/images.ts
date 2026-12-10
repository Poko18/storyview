// Where GitHub keeps the images of a description: pasted ones, ones committed to a repository, and the
// signed addresses GitHub renders those as. The app fetches these itself, with your token when GitHub needs
// it, so no other host learns that you opened a page.
const GITHUB_IMAGE =
  /^https:\/\/(github\.com\/(user-attachments\/assets\/[\w-]+|[\w.-]+\/[\w.-]+\/(blob|raw)\/.+)|raw\.githubusercontent\.com\/.+|(private-)?user-images\.githubusercontent\.com\/.+)$/;

const shown = (src: string) => (GITHUB_IMAGE.test(src) ? `/api/image?url=${encodeURIComponent(src)}` : undefined);

export { GITHUB_IMAGE, shown };
