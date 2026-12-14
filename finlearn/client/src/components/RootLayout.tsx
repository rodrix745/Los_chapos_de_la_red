import { Outlet, useRouterState } from "@tanstack/react-router"

export function RootLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const standalone = ["/", "/login", "/register", "/budget", "/simulator", "/account", "/admin"].includes(pathname) || pathname.startsWith("/learn")

  return (
    <>
      <svg className="mascot-filter" aria-hidden="true" width="0" height="0">
        <defs>
          <filter id="mascot-outline" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
            <feMorphology in="SourceAlpha" operator="dilate" radius="2.5" result="edge" />
            <feFlood floodColor="#fffdf4" result="cream" />
            <feComposite in="cream" in2="edge" operator="in" result="outline" />
            <feMerge result="outlined">
              <feMergeNode in="outline" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
            <feDropShadow in="outlined" dx="0" dy="1" stdDeviation="1.5" floodColor="#163300" floodOpacity=".3" />
          </filter>
        </defs>
      </svg>
      {standalone ? <Outlet /> : <main className="min-h-screen flex items-center justify-center bg-gray-950 text-gray-100"><Outlet /></main>}
    </>
  )
}
