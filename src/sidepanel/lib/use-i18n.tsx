// React side of i18n: re-render on language change; React nodes as message parameters.
import { Fragment, useSyncExternalStore, type ReactNode } from "react"
import { getLang, subscribeLang, t, type MessageKey } from "../../shared/i18n"

export function useI18n() {
  const lang = useSyncExternalStore(subscribeLang, getLang)
  return { lang, t }
}

/** Like t(), with React nodes as parameters: each language keeps its own word order. */
export function tn(key: MessageKey, nodes: Record<string, ReactNode>): ReactNode {
  return t(key)
    .split(/\{(\w+)\}/)
    .map((part, i) => (i % 2 ? <Fragment key={i}>{nodes[part] ?? `{${part}}`}</Fragment> : part))
}
