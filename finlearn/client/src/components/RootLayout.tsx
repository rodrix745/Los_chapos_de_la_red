import { Outlet, useRouterState } from "@tanstack/react-router"

export function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // These pages render their own full-page layout.
  if (pathname === "/" || pathname === "/login" || pathname === "/register" || pathname === "/budget" || pathname === "/simulator" || pathname === "/account" || pathname === "/admin" || pathname.startsWith("/learn")) return <Outlet />

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-950 text-gray-100">
      <Outlet />
    </main>
  )
}
