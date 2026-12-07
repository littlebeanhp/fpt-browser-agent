// The agent is waiting for the user: approve a risky action, or finish a step by hand. Drawn by the panel
// itself (never by page content), so a page cannot fake or click it.
import { ShieldAlert, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Pending, SessionView } from "@/sidepanel/store/session-reducer"
import { store } from "@/sidepanel/store/session-store"
import { useI18n } from "@/sidepanel/lib/use-i18n"

export function PendingCard({ session, pending }: { session: SessionView; pending: Pending }) {
  const { t } = useI18n()
  const confirm = pending.kind === "confirm"
  return (
    <div role="alertdialog" aria-live="assertive" aria-label={t(confirm ? "pending.confirmTitle" : "pending.handoffTitle")} data-kind="pending" className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary-soft p-3 text-xs">
      <div className="flex items-center gap-1.5 text-sm font-semibold">
        {confirm ? <ShieldAlert className="size-4" aria-hidden /> : <UserRound className="size-4" aria-hidden />}
        {t(confirm ? "pending.confirmTitle" : "pending.handoffTitle")}
      </div>
      {confirm ? (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">{t("pending.category")}</dt>
          <dd>{t(`category.${pending.category}`)}</dd>
          <dt className="text-muted-foreground">{t("pending.site")}</dt>
          <dd className="break-all">{pending.host}</dd>
          {pending.label && (
            <>
              <dt className="text-muted-foreground">{t("pending.target")}</dt>
              <dd className="break-words">“{pending.label}”</dd>
            </>
          )}
        </dl>
      ) : (
        <p className="whitespace-pre-wrap break-words">{pending.message}</p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={() => store.answer(session.n, false)}>
          {t(confirm ? "pending.decline" : "pending.cantDo")}
        </Button>
        <Button size="sm" onClick={() => store.answer(session.n, true)}>
          {t(confirm ? "pending.approve" : "pending.done")}
        </Button>
      </div>
    </div>
  )
}
