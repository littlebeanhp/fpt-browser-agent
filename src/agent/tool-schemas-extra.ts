// Tool definitions for files (upload, download checks) and testing (viewport, network faults).
import type { ToolSchema } from "@/agent/tool-schemas"

const int = (description?: string) => ({ type: "integer", ...(description ? { description } : {}) })
const num = { type: "number" }
const str = (description: string) => ({ type: "string", description })

export const EXTRA_TOOLS: readonly ToolSchema[] = [
  {
    name: "upload_file",
    description: "Put file(s) the user attached in the chat into a file upload field (or drop them on a drop zone). ref: the file input, or the visible upload button / drop zone. files: attached file names (see the request).",
    parameters: {
      type: "object",
      properties: { ref: int("Upload field, button or drop zone"), files: { type: "array", items: { type: "string" }, description: "Names of attached files" } },
      required: ["ref", "files"],
    },
  },
  {
    name: "downloads",
    description: "Check the files pages downloaded during this request: name, size, type and whether each really arrived (complete, failed, empty, HTML error page). Waits up to wait_seconds for downloads still in progress. Clicks already report downloads they start.",
    parameters: { type: "object", properties: { wait_seconds: num } },
  },
  {
    name: "viewport",
    description: "Testing: emulate a screen size to check responsive layout. preset mobile (390x844), tablet (820x1180), desktop (1440x900), or width+height; reset restores the window. Lasts until the end of this request. Then read_page / screenshot.",
    parameters: { type: "object", properties: { preset: { type: "string", enum: ["mobile", "tablet", "desktop", "reset"] }, width: num, height: num } },
  },
  {
    name: "network",
    description:
      'Testing: monitor and break the network of this tab to see how the site handles errors. action "log": recorded requests (failed_only, filter); "clear": empty the log; "fault": make requests matching url_pattern (wildcards *) get an HTTP status (fault="status", status 500/503…), fail (fault="fail", error TimedOut, ConnectionRefused, InternetDisconnected…) or be delayed (fault="delay", delay_ms); "throttle": preset offline / slow-3g / fast-3g / none; "reset": remove faults and throttling. Everything ends with this request.',
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["log", "clear", "fault", "throttle", "reset"] },
        url_pattern: str('e.g. "*://*/api/*" or "*checkout*"'),
        fault: { type: "string", enum: ["status", "fail", "delay"] },
        status: int(),
        error: { type: "string", enum: ["Failed", "TimedOut", "ConnectionRefused", "ConnectionReset", "InternetDisconnected", "NameNotResolved", "AccessDenied"] },
        delay_ms: int(),
        preset: { type: "string", enum: ["offline", "slow-3g", "fast-3g", "none"] },
        failed_only: { type: "boolean" },
        filter: str("Only URLs containing this text"),
      },
      required: ["action"],
    },
  },
]
