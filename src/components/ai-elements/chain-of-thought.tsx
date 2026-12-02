// AI Elements · Chain of Thought (adapted: custom header icon, a "failed" step state, a timeline rail
// between steps, square corners).
import { useControllableState } from "@radix-ui/react-use-controllable-state"
import { BrainIcon, ChevronDownIcon, DotIcon, type LucideIcon } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"
import { createContext, memo, useContext, useMemo } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"

interface ChainOfThoughtContextValue {
  isOpen: boolean
  setIsOpen: (open: boolean) => void
}

const ChainOfThoughtContext = createContext<ChainOfThoughtContextValue | null>(null)

const useChainOfThought = () => {
  const context = useContext(ChainOfThoughtContext)
  if (!context) throw new Error("ChainOfThought components must be used within ChainOfThought")
  return context
}

export type ChainOfThoughtProps = ComponentProps<"div"> & {
  open?: boolean
  defaultOpen?: boolean
  onOpenChange?: (open: boolean) => void
}

export const ChainOfThought = memo(({ className, open, defaultOpen = false, onOpenChange, children, ...props }: ChainOfThoughtProps) => {
  const [isOpen, setIsOpen] = useControllableState({ defaultProp: defaultOpen, onChange: onOpenChange, prop: open })
  const value = useMemo(() => ({ isOpen, setIsOpen }), [isOpen, setIsOpen])
  return (
    <ChainOfThoughtContext.Provider value={value}>
      <div className={cn("w-full", className)} {...props}>
        {children}
      </div>
    </ChainOfThoughtContext.Provider>
  )
})

export type ChainOfThoughtHeaderProps = ComponentProps<typeof CollapsibleTrigger> & { icon?: ReactNode }

export const ChainOfThoughtHeader = memo(({ className, children, icon, ...props }: ChainOfThoughtHeaderProps) => {
  const { isOpen, setIsOpen } = useChainOfThought()
  return (
    <Collapsible onOpenChange={setIsOpen} open={isOpen}>
      <CollapsibleTrigger
        className={cn(
          "flex w-full items-center gap-2 rounded-md text-xs font-medium text-foreground-2 transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
          className,
        )}
        {...props}
      >
        {icon ?? <BrainIcon className="size-4" />}
        <span className="flex-1 text-left">{children ?? "Chain of Thought"}</span>
        <ChevronDownIcon className={cn("size-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </CollapsibleTrigger>
    </Collapsible>
  )
})

export type ChainOfThoughtStepStatus = "complete" | "active" | "pending" | "failed"

export type ChainOfThoughtStepProps = ComponentProps<"li"> & {
  icon?: LucideIcon
  label: ReactNode
  description?: ReactNode
  status?: ChainOfThoughtStepStatus
  /** Right-aligned status mark (spinner, check, cross). */
  indicator?: ReactNode
}

const stepStatusStyles: Record<ChainOfThoughtStepStatus, string> = {
  active: "text-foreground",
  complete: "text-foreground-2",
  pending: "text-muted-foreground/60",
  failed: "text-foreground",
}

const iconStatusStyles: Record<ChainOfThoughtStepStatus, string> = {
  active: "bg-primary-soft text-primary-text",
  complete: "bg-muted text-foreground-2",
  pending: "bg-muted text-muted-foreground",
  failed: "bg-destructive/10 text-destructive",
}

export const ChainOfThoughtStep = memo(
  ({ className, icon: Icon = DotIcon, label, description, status = "complete", indicator, children, ...props }: ChainOfThoughtStepProps) => (
    <li
      className={cn(
        "relative flex gap-2 py-1.5 text-xs animate-in fade-in-0 slide-in-from-top-1",
        "not-last:before:absolute not-last:before:top-8 not-last:before:-bottom-0.5 not-last:before:left-[11px] not-last:before:w-px not-last:before:bg-border",
        stepStatusStyles[status],
        className,
      )}
      {...props}
    >
      <span className={cn("grid size-6 shrink-0 place-items-center rounded-md", iconStatusStyles[status])} aria-hidden>
        <Icon className="size-3.5" />
      </span>
      <div className="min-w-0 flex-1 space-y-1 pt-1">
        <div className="flex items-start gap-2 break-words">
          <span className="flex-1">{label}</span>
          {indicator}
        </div>
        {description && <div className="text-muted-foreground">{description}</div>}
        {children}
      </div>
    </li>
  ),
)

export type ChainOfThoughtContentProps = ComponentProps<typeof CollapsibleContent>

export const ChainOfThoughtContent = memo(({ className, children, ...props }: ChainOfThoughtContentProps) => {
  const { isOpen } = useChainOfThought()
  return (
    <Collapsible open={isOpen}>
      <CollapsibleContent
        className={cn(
          "mt-1.5 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:slide-in-from-top-1",
          className,
        )}
        {...props}
      >
        <ol>{children}</ol>
      </CollapsibleContent>
    </Collapsible>
  )
})

export type ChainOfThoughtImageProps = ComponentProps<"div"> & { caption?: string }

export const ChainOfThoughtImage = memo(({ className, children, caption, ...props }: ChainOfThoughtImageProps) => (
  <div className={cn("mt-1.5 space-y-1", className)} {...props}>
    {children}
    {caption && <p className="text-muted-foreground">{caption}</p>}
  </div>
))

ChainOfThought.displayName = "ChainOfThought"
ChainOfThoughtHeader.displayName = "ChainOfThoughtHeader"
ChainOfThoughtStep.displayName = "ChainOfThoughtStep"
ChainOfThoughtContent.displayName = "ChainOfThoughtContent"
ChainOfThoughtImage.displayName = "ChainOfThoughtImage"
