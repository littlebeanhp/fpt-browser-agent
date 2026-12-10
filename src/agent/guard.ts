// What stands between a tool call and the page: the user's site rules, and confirmation of risky actions.
import * as B from "@/browser"
import { classify, type Category } from "@/agent/hitl"
import { checkSite } from "@/agent/site-policy"
import type { Settings } from "@/shared/settings"
import type { PermissionLevel } from "@/shared/permission"

export interface ConfirmRequest {
  category: Category
  tool: string
  /** The button / link the action lands on. */
  label: string
  host: string
}

/** What the tools need from the session: the user's settings and a way to ask the user. */
export interface ToolContext {
  settings: Pick<Settings, "confirmRisky" | "blockedHosts" | "allowedHosts"> & Partial<Pick<Settings, "saveFiles" | "vision" | "permission">>
  /** Resolves true when the user approves. Rejects when the run is stopped. */
  confirm: (req: ConfirmRequest) => Promise<boolean>
  /** Resolves when the user says they are done with the step they were asked to do. */
  handoff: (message: string) => Promise<void>
  /** Files the user attached in this conversation (for upload_file). */
  attachments?: () => readonly B.UploadFile[]
  /** When the current request started (ms epoch): downloads after it are this request's. */
  runStart?: number
}

export class DeclinedError extends Error {
  constructor(label: string) {
    super(`The user declined this action${label ? ` ("${label}")` : ""}. Do not retry it or look for a way around: tell the user what you could not do.`)
  }
}

/** Throws when the tab (or a URL about to be opened) is on a site the user blocked. */
export async function guardSite(ctx: ToolContext | undefined, tabId: number, url?: string): Promise<void> {
  if (!ctx) return
  checkSite(url, ctx.settings)
  if (tabId >= 0) checkSite((await chrome.tabs.get(tabId).catch(() => undefined))?.url, ctx.settings)
}

type Where = Parameters<typeof B.describeTarget>[1]

/** The session's level; callers that only set confirmRisky (older code, tests) get auto / turbo. */
export const levelOf = (ctx: ToolContext): PermissionLevel => ctx.settings.permission ?? (ctx.settings.confirmRisky ? "auto" : "turbo")

/**
 * Asks the user before a click / submit: in auto when it matches a risky category, in review always.
 * Throws DeclinedError on "no".
 */
export async function guardAction(ctx: ToolContext | undefined, tabId: number, tool: string, where: Where): Promise<void> {
  if (!ctx) return
  const level = levelOf(ctx)
  if (level === "turbo") return
  const target = await B.describeTarget(tabId, where).catch(() => undefined)
  if (!target) {
    if (level === "review") await guardReview(ctx, tabId, tool, "")
    return
  }
  const category = classify(target, target.host) ?? (level === "review" ? "review_action" : undefined)
  if (!category) return
  if (!(await ctx.confirm({ category, tool, label: target.name, host: target.host }))) throw new DeclinedError(target.name)
}

/** Review level only: asks before an action that has no button to name (navigate, type, fault injection…). */
export async function guardReview(ctx: ToolContext | undefined, tabId: number, tool: string, label: string): Promise<void> {
  if (!ctx || levelOf(ctx) !== "review") return
  const url = tabId >= 0 ? (await chrome.tabs.get(tabId).catch(() => undefined))?.url : undefined
  let host = ""
  try {
    host = url ? new URL(url).hostname : ""
  } catch {}
  if (!(await ctx.confirm({ category: "review_action", tool, label, host }))) throw new DeclinedError(label)
}
