// The session's conversation: user turns, the agent's activity, its answers.
import { CircleAlert, Info } from "lucide-react"
import { Conversation as AiConversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation"
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message"
import { Shimmer } from "@/components/ai-elements/shimmer"
import { Alert, AlertDescription } from "@/components/ui/alert"
import type { Item, SessionView } from "../store/session-reducer"
import { ActivityGroup } from "./activity-group"
import { EmptyState } from "./empty-state"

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
          <AlertDescription className="text-xs text-foreground-2">{item.text}</AlertDescription>
        </Alert>
      )
    case "activity":
      return <ActivityGroup item={item} />
  }
}

export function Conversation({ session, onPick }: { session: SessionView; onPick: (text: string) => void }) {
  const waiting = session.running && session.items.at(-1)?.kind === "user"
  return (
    <AiConversation className="conversation" aria-live="polite" aria-label={`Session ${session.n}`}>
      {session.items.length === 0 ? (
        <EmptyState onPick={onPick} />
      ) : (
        <ConversationContent className="thread">
          {session.items.map((item) => (
            <Row key={item.id} item={item} />
          ))}
          {waiting && <Shimmer className="text-xs">Đang đọc yêu cầu…</Shimmer>}
        </ConversationContent>
      )}
      <ConversationScrollButton />
    </AiConversation>
  )
}
