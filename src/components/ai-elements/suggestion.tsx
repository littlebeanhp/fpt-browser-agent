// AI Elements · Suggestion (adapted: stacked list for a narrow side panel, square corners, wrapping text).
import type { ComponentProps } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export const Suggestions = ({ className, ...props }: ComponentProps<"div">) => (
  <div className={cn("flex w-full flex-col gap-1.5", className)} {...props} />
)

export type SuggestionProps = Omit<ComponentProps<typeof Button>, "onClick"> & {
  suggestion: string
  onClick?: (suggestion: string) => void
}

export const Suggestion = ({ suggestion, onClick, className, variant = "outline", size = "sm", children, ...props }: SuggestionProps) => (
  <Button
    className={cn("h-auto min-h-8 justify-start py-1.5 text-left font-normal whitespace-normal", className)}
    onClick={() => onClick?.(suggestion)}
    size={size}
    type="button"
    variant={variant}
    {...props}
  >
    {children || suggestion}
  </Button>
)
