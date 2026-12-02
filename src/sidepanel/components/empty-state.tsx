import { Bot, CloudSun, FileText, KeyRound, Languages, Newspaper, PanelsTopLeft, ShieldCheck, ShoppingCart, Sparkles } from "lucide-react"
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Separator } from "@/components/ui/separator"
import type { MessageKey } from "@/shared/i18n"
import { useI18n } from "@/sidepanel/lib/use-i18n"

/** Short on purpose: one line each in the narrow panel. */
const SUGGESTIONS: { icon: typeof Bot; text: MessageKey }[] = [
  { icon: FileText, text: "empty.s1" },
  { icon: Newspaper, text: "empty.s2" },
  { icon: CloudSun, text: "empty.s3" },
  { icon: Sparkles, text: "empty.s4" },
  { icon: ShoppingCart, text: "empty.s5" },
  { icon: Languages, text: "empty.s6" },
]

const FACTS: { icon: typeof Bot; text: MessageKey }[] = [
  { icon: PanelsTopLeft, text: "empty.f1" },
  { icon: ShieldCheck, text: "empty.f2" },
  { icon: KeyRound, text: "empty.f3" },
]

export function EmptyState({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useI18n()
  return (
    <Empty className="justify-start gap-5 px-5 pt-10 pb-6">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-11 bg-primary-soft text-primary-text [&_svg:not([class*='size-'])]:size-6">
          <Bot />
        </EmptyMedia>
        <EmptyTitle className="text-base font-semibold">{t("empty.title")}</EmptyTitle>
        <EmptyDescription className="text-xs">{t("empty.desc")}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-[340px] gap-3">
        <Suggestions>
          {SUGGESTIONS.map(({ icon: Icon, text }) => (
            <Suggestion
              key={text}
              suggestion={t(text)}
              onClick={onPick}
              title={t(text)}
              className="gap-2 bg-card text-xs whitespace-nowrap hover:border-primary/40 hover:bg-primary-soft"
            >
              <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate">{t(text)}</span>
            </Suggestion>
          ))}
        </Suggestions>
        <Separator />
        <ul className="flex w-full flex-col gap-1.5">
          {FACTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex gap-2 text-left text-[11px] text-foreground-2">
              <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{t(text)}</span>
            </li>
          ))}
        </ul>
      </EmptyContent>
    </Empty>
  )
}
