import { AlertTriangle, BookmarkCheck, CircleHelp, Hammer, Info, Lightbulb, MessageCircleQuestion, StickyNote, ThumbsUp, type LucideIcon } from "lucide-react"

import type { CalloutKind } from "@/lib/callouts"

/** The icons learners see on each box. */
export const CALLOUT_ICONS: Record<CalloutKind, LucideIcon> = {
  info: Info,
  note: StickyNote,
  tip: Lightbulb,
  warning: AlertTriangle,
  good: ThumbsUp,
  clarification: CircleHelp,
  reflect: MessageCircleQuestion,
  project: Hammer,
  takeaways: BookmarkCheck,
}
