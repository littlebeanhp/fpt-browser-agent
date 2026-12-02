// AI Elements · Shimmer (adapted: pure CSS animation instead of motion).
import type { CSSProperties, ElementType } from "react"
import { memo } from "react"
import { cn } from "@/lib/utils"

export interface TextShimmerProps {
  children: string
  as?: ElementType
  className?: string
  duration?: number
  spread?: number
}

export const Shimmer = memo(({ children, as: Component = "p", className, duration = 2, spread = 2 }: TextShimmerProps) => (
  <Component
    className={cn(
      "relative inline-block animate-shimmer bg-[length:250%_100%,auto] bg-clip-text text-transparent [background-repeat:no-repeat,padding-box]",
      "[--bg:linear-gradient(90deg,#0000_calc(50%-var(--spread)),var(--color-background),#0000_calc(50%+var(--spread)))]",
      className,
    )}
    style={
      {
        "--spread": `${children.length * spread}px`,
        animationDuration: `${duration}s`,
        backgroundImage: "var(--bg), linear-gradient(var(--color-muted-foreground), var(--color-muted-foreground))",
      } as CSSProperties
    }
  >
    {children}
  </Component>
))
Shimmer.displayName = "Shimmer"
