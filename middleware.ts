import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { GATE_COOKIE, LEGACY_COOKIE, verifySessionToken } from "@/lib/gate";

function homeUrl(request: NextRequest) {
  const home = request.nextUrl.clone();
  home.pathname = "/";
  home.search = "";
  return home;
}

function route(request: NextRequest, open: boolean) {
  const { pathname } = request.nextUrl;

  if (open) {
    if (pathname === "/login") return NextResponse.redirect(homeUrl(request));
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (pathname === "/login") return NextResponse.next();

  const login = request.nextUrl.clone();
  login.pathname = "/login";
  login.search = "";
  if (pathname !== "/") login.searchParams.set("next", pathname);
  return NextResponse.redirect(login);
}

export async function middleware(request: NextRequest) {
  const open = await verifySessionToken(request.cookies.get(GATE_COOKIE)?.value);
  const response = route(request, open);
  // Browsers from before signed sessions still carry the plain password.
  if (request.cookies.has(LEGACY_COOKIE)) response.cookies.delete(LEGACY_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
