// The course email links to /challenge?invite=CODE&day=N&lang=xx. Sign-up, email confirmation
// and sign-in all leave the page, so the invite is kept for this browser until the person joins.
const KEY = 'gcInvite'

export interface ChallengeInvite {
  invite: string
  day: number | null
  lang: string | null
}

export function captureChallengeInvite() {
  if (window.location.pathname !== '/challenge') return
  const qs = new URLSearchParams(window.location.search)
  const invite = qs.get('invite')
  if (!invite) return
  const day = parseInt(qs.get('day') || '', 10)
  const value: ChallengeInvite = {
    invite: invite.slice(0, 40),
    day: day >= 1 && day <= 100 ? day : null,
    lang: qs.get('lang') === 'es' ? 'es' : qs.get('lang') === 'en' ? 'en' : null,
  }
  try { localStorage.setItem(KEY, JSON.stringify(value)) } catch { /* private mode */ }
}

export function readChallengeInvite(): ChallengeInvite | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return v && typeof v.invite === 'string' ? v : null
  } catch {
    return null
  }
}

export function clearChallengeInvite() {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}
