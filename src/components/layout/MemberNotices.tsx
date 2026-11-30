import { useDismissMemberNotice, useMemberNotices } from '../../hooks/useMemberNotices'

/**
 * Tells someone, the next time they open the app, that another person in the
 * household changed their diet or won't-eat list. Each notice stays until it
 * is dismissed.
 */
export function MemberNotices() {
  const { data: notices = [] } = useMemberNotices()
  const dismiss = useDismissMemberNotice()

  if (notices.length === 0) return null

  return (
    <div role="status" aria-label="Changes made for you">
      {notices.map(notice => (
        <div
          key={notice.id}
          className="bg-accent/20 text-text border-b border-accent/40 text-sm px-4 py-2 w-full flex items-center justify-between gap-3"
        >
          <span>
            {notice.message} You can review it under Household.
          </span>
          <button
            onClick={() => dismiss.mutate(notice.id)}
            disabled={dismiss.isPending}
            className="shrink-0 text-xs font-semibold underline"
          >
            Got it
          </button>
        </div>
      ))}
    </div>
  )
}
