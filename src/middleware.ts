import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isTeacherRoute =
    pathname.startsWith("/teacher") && pathname !== "/teacher/login";
  const isStudentRoute =
    pathname.startsWith("/student") && pathname !== "/student/login";

  if (!isTeacherRoute && !isStudentRoute) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (isTeacherRoute) {
    if (!session || session.role !== "teacher") {
      return NextResponse.redirect(new URL("/teacher/login", request.url));
    }
  }

  if (isStudentRoute) {
    if (!session || session.role !== "student") {
      return NextResponse.redirect(new URL("/student/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/teacher/:path*", "/student/:path*"],
};
