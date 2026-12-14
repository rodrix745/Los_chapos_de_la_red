import { Outlet, useRouterState } from "@tanstack/react-router"

export function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  // These pages render their own full-page layout.
  if (pathname === "/login" || pathname === "/register" || pathname === "/budget" || pathname.startsWith("/learn")) return <Outlet />

  return (
    <div lang="es">
      <Outlet />
    </div>
  )
}
