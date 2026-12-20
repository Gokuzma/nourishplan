interface WordmarkProps {
  /** Size in px; left out, it takes the size of the text around it. */
  size?: number
}

// The N with the leaf (public/n-leaf-mark.png) is its own drawing, cut to its own box: this is its width over its height
const MARK_ASPECT = 260 / 240
// Its height against the size of the letters around it, so it stands as tall as the font's own N
const MARK_HEIGHT_EM = 0.84

/**
 * The app's name: "Nourishplan" in the italic serif, its N the logo's N with the leaf.
 * Instrument Serif has one weight: no bold, or the browser thickens the letters and not the N.
 * The name is the dark sage (the light sage in dark mode).
 * The N's picture is only a shape: it is painted in the same colour as the letters,
 * so it follows the theme. Screen readers and tests get "NourishPlan" as one word.
 */
export function Wordmark({ size }: WordmarkProps) {
  return (
    <>
      <span className="sr-only">NourishPlan</span>
      <span
        aria-hidden="true"
        className="serif-italic font-normal leading-[0.9] tracking-[-0.03em] text-[var(--tomato-deep)] whitespace-nowrap"
        style={size ? { fontSize: size } : undefined}
      >
        <span
          data-testid="wordmark-n"
          style={{
            display: 'inline-block',
            height: `${MARK_HEIGHT_EM}em`,
            width: `${MARK_HEIGHT_EM * MARK_ASPECT}em`,
            backgroundColor: 'currentColor',
            WebkitMaskImage: 'url(/n-leaf-mark.png)',
            maskImage: 'url(/n-leaf-mark.png)',
            WebkitMaskSize: '100% 100%',
            maskSize: '100% 100%',
            // the "o" tucks in under the leaf, which sits above the small letters
            marginRight: '-0.3em',
          }}
        />
        ourishplan
      </span>
    </>
  )
}
