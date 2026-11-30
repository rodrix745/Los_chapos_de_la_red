import { Outlet, useRouterState } from "@tanstack/react-router"

export function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  if (pathname === "/login" || pathname === "/register") return <Outlet />

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-950 text-gray-100">
      <Outlet />
    </main>
  )
}
