// AI Elements · Conversation (adapted: no `ai` SDK types, no download action, square scroll button).
import { ArrowDownIcon } from "lucide-react"
import type { ComponentProps } from "react"
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type ConversationProps = ComponentProps<typeof StickToBottom>

export const Conversation = ({ className, ...props }: ConversationProps) => (
  <StickToBottom className={cn("relative flex-1 overflow-y-hidden", className)} initial="instant" resize="smooth" role="log" {...props} />
)

export type ConversationContentProps = ComponentProps<typeof StickToBottom.Content>

// The scroller's overflow is set here, not left to StickToBottom: it only sets it once, on mount, and a
// conversation that starts on the empty state mounts this later — it would then never scroll.
export const ConversationContent = ({ className, scrollClassName, ...props }: ConversationContentProps) => (
  <StickToBottom.Content className={cn("flex flex-col gap-4 p-3", className)} scrollClassName={cn("overflow-y-auto", scrollClassName)} {...props} />
)

export const ConversationScrollButton = ({ className, ...props }: ComponentProps<typeof Button>) => {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext()
  if (isAtBottom) return null
  return (
    <Button
      className={cn("absolute bottom-3 left-1/2 -translate-x-1/2 bg-card shadow-sm", className)}
      onClick={() => void scrollToBottom()}
      size="icon-sm"
      type="button"
      variant="outline"
      {...props}
    >
      <ArrowDownIcon />
    </Button>
  )
}
