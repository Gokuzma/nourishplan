// The kitchen timer's ring. A phone only lets a page make sound once it has
// been touched, so the sound is readied by the tap that starts a timer and
// kept, then rings over and over until the cook stops it.

interface AudioSessionNavigator {
  audioSession?: { type: string }
}

let context: AudioContext | null = null
let ringing: number | null = null

/** Called from the tap that starts a timer, so the ring can sound later. */
export function readyTimerSound(): void {
  try {
    if (!context) context = new AudioContext()
    if (context.state !== 'running') void context.resume()
  } catch {
    // No sound on this browser: the notice on the page still shows
  }
}

// The ring is heard with the phone's ring switch on silent (iPhone), and gives
// the speaker back to other sounds when it stops
function setAudioSession(type: 'playback' | 'auto'): void {
  const session = (navigator as AudioSessionNavigator).audioSession
  if (session) session.type = type
}

function beepTwice(): void {
  if (!context) return
  if (context.state !== 'running') void context.resume()
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.frequency.value = 880
  const start = context.currentTime
  gain.gain.setValueAtTime(0.4, start)
  gain.gain.setValueAtTime(0, start + 0.15)
  gain.gain.setValueAtTime(0.4, start + 0.25)
  gain.gain.setValueAtTime(0, start + 0.4)
  oscillator.start(start)
  oscillator.stop(start + 0.5)
}

/** Rings until stopTimerRinging is called. */
export function startTimerRinging(): void {
  if (ringing != null) return
  readyTimerSound()
  setAudioSession('playback')
  beepTwice()
  ringing = window.setInterval(beepTwice, 1500)
}

export function stopTimerRinging(): void {
  if (ringing != null) window.clearInterval(ringing)
  ringing = null
  setAudioSession('auto')
}
