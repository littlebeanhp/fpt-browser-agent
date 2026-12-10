// How much the agent may do without asking: chosen per session in the composer, default from ⚙.
//   review: every action that changes the page asks first (reads never ask).
//   auto:   only risky actions ask (send, pay, delete, publish, account changes, banking sites).
//   turbo:  nothing asks. The hard limits still hold (no passwords/OTP/cards, blocked sites, no JavaScript URLs).

export type PermissionLevel = "review" | "auto" | "turbo"

export const PERMISSION_LEVELS: readonly PermissionLevel[] = ["review", "auto", "turbo"]

export const isPermissionLevel = (v: unknown): v is PermissionLevel => PERMISSION_LEVELS.includes(v as PermissionLevel)

/** Stored value, or the pre-level switch "ask before risky actions" (off = turbo). */
export function permissionOf(stored: { permission?: unknown; confirmRisky?: unknown }): PermissionLevel {
  if (isPermissionLevel(stored.permission)) return stored.permission
  return stored.confirmRisky === false ? "turbo" : "auto"
}

/** Settings with a session's level applied (confirmRisky follows it). */
export function withPermission<S extends { permission: PermissionLevel }>(s: S, level?: PermissionLevel): S & { confirmRisky: boolean } {
  const permission = level ?? s.permission
  return { ...s, permission, confirmRisky: permission !== "turbo" }
}
