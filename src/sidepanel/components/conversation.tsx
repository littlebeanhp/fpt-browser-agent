// The session's conversation: user turns, the agent's activity, its answers.
import { CircleAlert, Info } from "lucide-react"
import { Conversation as AiConversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation"
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { Alert, AlertDescription } from "@/components/ui/alert"
import type { Item, SessionView } from "@/sidepanel/store/session-reducer"
import { ActivityGroup } from "@/sidepanel/components/activity-group"
import { EmptyState } from "@/sidepanel/components/empty-state"
import { PendingCard } from "@/sidepanel/components/pending-card"
import { GenerativeUi } from "@/sidepanel/components/generative-ui"
import { textOf } from "@/shared/i18n"
import { useI18n } from "@/sidepanel/lib/use-i18n"

function Row({ item }: { item: Item }) {
  switch (item.kind) {
    case "user":
      return (
        <Message from="user" data-kind="user">
          <MessageContent>{item.text}</MessageContent>
        </Message>
      )
    case "assistant":
      return (
        <Message from="assistant" data-kind="assistant">
          <MessageContent>
            <MessageResponse>{item.text}</MessageResponse>
          </MessageContent>
        </Message>
      )
    case "error":
      return (
        <Alert variant="destructive" className="border-destructive/30 bg-destructive/5" data-kind="error">
          <CircleAlert />
          <AlertDescription className="text-xs">{item.text}</AlertDescription>
        </Alert>
      )
    case "notice":
      return (
        <Alert className="bg-muted" role="status" data-kind="notice">
          <Info />
          <AlertDescription className="text-xs text-foreground-2">{textOf(item.text)}</AlertDescription>
        </Alert>
      )
    case "activity":
      return <ActivityGroup item={item} />
    case "ui":
      return (
        <Message from="assistant">
          <MessageContent>
            <GenerativeUi spec={item.spec} />
          </MessageContent>
        </Message>
      )
  }
}

export function Conversation({ session, onPick }: { session: SessionView; onPick: (text: string) => void }) {
  const { t } = useI18n()
  const waiting = session.running && session.items.at(-1)?.kind === "user"
  return (
    <AiConversation className="conversation" aria-live="polite" aria-label={t("sessions.label", { n: session.n })}>
      {session.items.length === 0 ? (
        <div className="h-full overflow-y-auto">
          <EmptyState onPick={onPick} />
        </div>
      ) : (
        <ConversationContent className="thread">
          {session.items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
          {session.pending && <PendingCard session={session} pending={session.pending} />}
          {waiting && <Shimmer className="text-xs">{t("conversation.reading")}</Shimmer>}
        </ConversationContent>
      )}
      <ConversationScrollButton aria-label={t("conversation.scrollDown")} />
    </AiConversation>
  )
}
