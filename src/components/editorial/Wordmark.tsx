interface WordmarkProps {
  /** Size in px; left out, it takes the size of the text around it. */
  size?: number
}

/**
 * The app's name as the sidebar draws it: "Nourish·plan" in the italic serif
 * with the tomato dot. Screen readers and tests get "NourishPlan" as one word.
 */
export function Wordmark({ size }: WordmarkProps) {
  return (
    <>
      <span className="sr-only">NourishPlan</span>
      <span
        aria-hidden="true"
        className="serif-italic font-semibold leading-[0.9] tracking-[-0.03em] text-[var(--ink)]"
        style={size ? { fontSize: size } : undefined}
      >
        Nourish<span className="not-italic text-[var(--tomato)]">·</span>plan
      </span>
    </>
  )
}
