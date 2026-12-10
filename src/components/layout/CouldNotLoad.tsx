/** Shown in place of a page whose file could not be fetched. */
export function CouldNotLoad() {
  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 font-sans">
      <p className="serif" style={{ fontSize: 16, marginBottom: 12 }}>This page could not load. Check your connection and try again.</p>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>Reload</button>
    </div>
  )
}
