interface EaterDotsProps {
  /** The people eating this meal. */
  eaters: { id: string; name: string }[]
}

/**
 * Who is eating a meal: one small circle with an initial per person. People
 * who are away for the meal are simply not there.
 */
export function EaterDots({ eaters }: EaterDotsProps) {
  if (eaters.length === 0) return null
  const names = eaters.map(eater => eater.name).join(', ')
  // One letter each, or two for people whose names start the same (Kid Ada, Kid Ben)
  const first = (name: string) => (name.trim()[0] ?? '?').toUpperCase()
  const short = (name: string) => {
    if (eaters.filter(eater => first(eater.name) === first(name)).length < 2) return first(name)
    const words = name.trim().split(/\s+/)
    return (words.length > 1 ? words[0][0] + words[1][0] : name.trim().slice(0, 2)).toUpperCase()
  }
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={`Eating: ${names}`} title={`Eating: ${names}`} data-testid="eater-dots">
      {eaters.map(eater => (
        <span
          key={eater.id}
          aria-hidden="true"
          className="inline-flex items-center justify-center rounded-full bg-primary/15 text-primary font-sans font-semibold"
          style={{ minWidth: 16, height: 16, padding: '0 3px', fontSize: 9, lineHeight: 1 }}
        >
          {short(eater.name)}
        </span>
      ))}
    </span>
  )
}
