// AI Elements · Prompt Input (adapted: text only — no attachments, menus or `ai` types; the submit
// button turns into Stop while the agent runs).
import { ArrowUpIcon, SquareIcon } from "lucide-react"
import type { ComponentProps, FormEvent, HTMLAttributes, KeyboardEventHandler } from "react"
import { useState } from "react"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { cn } from "@/lib/utils"

export type PromptInputStatus = "ready" | "streaming"

export type PromptInputProps = Omit<HTMLAttributes<HTMLFormElement>, "onSubmit"> & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export const PromptInput = ({ className, onSubmit, children, ...props }: PromptInputProps) => (
  <form
    className={cn("w-full", className)}
    onSubmit={(e) => {
      e.preventDefault()
      onSubmit(e)
    }}
    {...props}
  >
    {/* InputGroup dims itself when ANY control inside is disabled (has-disabled): the tab chip and the empty-text
        send button are disabled often, which greyed out the whole box. Only a disabled textarea dims it here. */}
    <InputGroup className="h-auto flex-col items-stretch bg-card text-foreground shadow-xs has-disabled:bg-card has-disabled:opacity-100 dark:bg-card dark:has-disabled:bg-card has-[textarea:disabled]:opacity-60 has-[[data-slot=input-group-control]:focus-visible]:border-primary/60 has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-ring/15">{children}</InputGroup>
  </form>
)

export type PromptInputTextareaProps = ComponentProps<typeof InputGroupTextarea>

/** Enter submits (unless the submit button is disabled or an IME is composing); Shift+Enter adds a line. */
export const PromptInputTextarea = ({ onKeyDown, className, ...props }: PromptInputTextareaProps) => {
  const [composing, setComposing] = useState(false)
  const handleKeyDown: KeyboardEventHandler<HTMLTextAreaElement> = (e) => {
    onKeyDown?.(e)
    if (e.defaultPrevented || e.key !== "Enter" || e.shiftKey || composing || e.nativeEvent.isComposing) return
    e.preventDefault()
    const form = e.currentTarget.form
    const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]')
    if (submit && !submit.disabled) form?.requestSubmit()
  }
  return (
    <InputGroupTextarea
      className={cn("field-sizing-content max-h-44 min-h-10 px-3 text-sm text-foreground placeholder:text-muted-foreground/80", className)}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={() => setComposing(false)}
      onKeyDown={handleKeyDown}
      {...props}
    />
  )
}

export const PromptInputFooter = ({ className, ...props }: Omit<ComponentProps<typeof InputGroupAddon>, "align">) => (
  <InputGroupAddon align="block-end" className={cn("cursor-default justify-between gap-1", className)} {...props} />
)

export const PromptInputTools = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex min-w-0 items-center gap-1", className)} {...props} />
)

export type PromptInputSubmitProps = ComponentProps<typeof InputGroupButton> & {
  status?: PromptInputStatus
  onStop?: () => void
}

export const PromptInputSubmit = ({ className, variant = "default", size = "icon-sm", status = "ready", onStop, children, ...props }: PromptInputSubmitProps) => {
  const running = status === "streaming"
  return (
    <InputGroupButton
      className={cn(running && "bg-foreground text-background hover:bg-foreground/85", className)}
      onClick={running ? onStop : undefined}
      size={size}
      type={running ? "button" : "submit"}
      variant={variant}
      {...props}
    >
      {children ?? (running ? <SquareIcon className="size-3" fill="currentColor" /> : <ArrowUpIcon />)}
    </InputGroupButton>
  )
}
