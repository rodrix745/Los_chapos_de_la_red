import { STATE_ICON, STATE_LABEL, type LessonState } from "../models/status"

// The state is always written out, never conveyed by colour alone (RNF-08).
export function StatusBadge({ state }: { state: LessonState }) {
  return (
    <span className={`learn-badge is-${state.toLowerCase().replace("_", "-")}`}>
      <span aria-hidden="true">{STATE_ICON[state]}</span> {STATE_LABEL[state]}
    </span>
  )
}
