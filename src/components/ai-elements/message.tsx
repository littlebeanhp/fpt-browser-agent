// AI Elements · Message (adapted: the response renders through our safe Markdown, not Streamdown —
// links show their real host and nothing is parsed as HTML).
import type { HTMLAttributes } from "react"
import { memo } from "react"
import { cn } from "@/lib/utils"
import { Markdown } from "@/sidepanel/components/markdown"

export type MessageProps = HTMLAttributes<HTMLDivElement> & { from: "user" | "assistant" }

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn("group flex w-full flex-col gap-2", from === "user" ? "is-user ml-auto max-w-[88%] items-end" : "is-assistant", className)}
    {...props}
  />
)

export const MessageContent = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn(
      "flex w-fit max-w-full min-w-0 flex-col gap-2 overflow-hidden break-words",
      "group-[.is-user]:rounded-lg group-[.is-user]:rounded-br-sm group-[.is-user]:bg-primary-soft group-[.is-user]:px-3 group-[.is-user]:py-2 group-[.is-user]:whitespace-pre-wrap",
      "group-[.is-assistant]:w-full",
      className,
    )}
    {...props}
  />
)

export const MessageResponse = memo(({ children, className }: { children: string; className?: string }) => (
  <Markdown text={children} className={className} />
))
MessageResponse.displayName = "MessageResponse"
