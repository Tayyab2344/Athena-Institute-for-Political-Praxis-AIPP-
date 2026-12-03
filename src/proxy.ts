import { after, NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { recordRedirectHit, resolveRedirect } from "@/lib/redirects/service";
import { validateDestination } from "@/lib/validations/redirect";

const KNOWN_PRIMARY_ROUTES = new Set([
  "/",
  "/about",
  "/contact",
  "/perspectives",
  "/programs",
  "/events",
  "/what-we-offer",
  "/research",
  "/journals",
  "/get-involved"
]);

export async function proxy(request: NextRequest, event?: NextFetchEvent) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/admin")) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-admin-path", pathname);
    return NextResponse.next({
      request: {
        headers: requestHeaders
      }
    });
  }

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.includes(".") ||
    KNOWN_PRIMARY_ROUTES.has(pathname)
  ) {
    return NextResponse.next();
  }

  try {
    const resolved = await resolveRedirect(pathname, { skipHitTracking: true });
    if (resolved) {
      const destCheck = validateDestination(resolved.destination);
      if (destCheck.valid) {
        try {
          after(async () => {
            await recordRedirectHit(resolved.id);
          });
        } catch {
          const hitPromise = recordRedirectHit(resolved.id);
          if (event && typeof event.waitUntil === "function") {
            event.waitUntil(hitPromise);
          } else {
            await hitPromise.catch(() => {});
          }
        }

        const dest = destCheck.destination;
        const targetUrl =
          dest.startsWith("http://") || dest.startsWith("https://")
            ? dest
            : new URL(dest, request.url).toString();

        return NextResponse.redirect(targetUrl, resolved.statusCode || 301);
      }
    }
  } catch {}

  return NextResponse.next();
}

export default proxy;

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"
  ]
};
