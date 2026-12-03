interface ModalCloseButtonProps {
  onClose: () => void
  disabled?: boolean
}

/**
 * The × at the top right of a pop-up. Put first inside the pop-up's scrolling
 * box: it takes no room and stays at the top while the rest scrolls, so the
 * way out is always in view (the Cancel at the foot of a long form is not).
 */
export function ModalCloseButton({ onClose, disabled = false }: ModalCloseButtonProps) {
  return (
    <div className="sticky top-0 z-10 h-0 flex justify-end" data-testid="modal-close">
      <button
        type="button"
        onClick={onClose}
        disabled={disabled}
        aria-label="Close"
        className="-mt-3 -mr-3 w-9 h-9 flex items-center justify-center rounded-full bg-surface border border-accent/30 text-text/70 hover:text-text shadow-sm disabled:opacity-50"
      >
        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg>
      </button>
    </div>
  )
}
