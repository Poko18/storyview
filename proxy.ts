import { NextResponse, type NextRequest } from "next/server";

// Without sign-in the app acts as whoever runs it, so it answers only under the names that person uses for
// it. A page elsewhere that points its own name at this machine (DNS rebinding) gets nothing.
const allowed = [
  "localhost",
  "127.0.0.1",
  "[::1]",
  ...(process.env.ALLOWED_HOSTS ?? "")
    .toLowerCase()
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean),
];

export function proxy(request: NextRequest) {
  if (process.env.AUTH_GITHUB_ID) return NextResponse.next();
  const host = (request.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  return allowed.includes(host)
    ? NextResponse.next()
    : new NextResponse("This host name is not allowed. Add it to ALLOWED_HOSTS.", { status: 403 });
}
