import { createFileRoute, redirect } from "@tanstack/react-router"
import { SimulatorPage } from "../modules/simulator/SimulatorPage"
import { isAuthenticated } from "../auth"

export const Route = createFileRoute("/simulator")({
  beforeLoad: () => {
    if (!isAuthenticated()) {
      throw redirect({ to: "/login" })
    }
  },
  component: SimulatorPage,
})
