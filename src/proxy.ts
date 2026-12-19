import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp, rateLimitedResponse } from "@/lib/rate-limit";

const isPublicRoute = createRouteMatcher(["/sign-in(.*)", "/sign-up(.*)"]);
const isSignInRoute = createRouteMatcher(["/sign-in(.*)"]);
const isApiRoute = createRouteMatcher(["/api(.*)", "/trpc(.*)"]);

function httpsRedirect(req: Request): NextResponse | null {
  if (process.env.NODE_ENV !== "production") return null;
  // Respect common proxy headers; only redirect when we can positively detect http.
  const proto =
    req.headers.get("x-forwarded-proto") ??
    new URL(req.url).protocol.replace(":", "");
  if (proto === "http") {
    const url = new URL(req.url);
    url.protocol = "https:";
    return NextResponse.redirect(url, 308);
  }
  return null;
}

export default clerkMiddleware(async (auth, req) => {
  const redirect = httpsRedirect(req);
  if (redirect) return redirect;

  // Rate limit login page access (defense-in-depth; Clerk performs actual auth).
  if (isSignInRoute(req)) {
    const ip = getClientIp(req);
    const rl = checkRateLimit({
      key: `login:${ip}`,
      limit: 20,
      windowMs: 60_000,
    });
    if (!rl.ok) {
      return rateLimitedResponse(rl);
    }
  }

  if (isPublicRoute(req)) {
    return;
  }

  if (isApiRoute(req)) {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: "Authentication required" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    return;
  }

  await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
