import { useEffect, useRef } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { LogOut } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/store'
import { mountScoreboard } from '@/challenge/scoreboard'
import { readChallengeInvite, clearChallengeInvite } from '@/challenge/invite'
import '@/challenge/scoreboard.css'

// Calls the genius-challenge edge function with the signed-in session.
async function callChallenge(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('genius-challenge', { body })
  if (error) {
    let code = 'http'
    if (error instanceof FunctionsHttpError) {
      try { code = (await error.context.json()).error || code } catch { /* not JSON */ }
    }
    throw Object.assign(new Error(code), { code })
  }
  return data
}

/**
 * The Genius Challenge scoreboard.
 * standalone: shown full-screen to a new sign-up who isn't approved yet. Joining with the
 * course invite approves them, so we reload into the full app.
 */
export default function Challenge({ standalone = false }: { standalone?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const { user, signOut } = useAuth()

  useEffect(() => {
    if (!ref.current) return
    const inv = readChallengeInvite()
    return mountScoreboard(ref.current, {
      call: async (body) => {
        const out = await callChallenge(body)
        if (body.action === 'join') clearChallengeInvite()
        return out
      },
      userId: user?.id,
      invite: inv?.invite,
      day: inv?.day,
      lang: inv?.lang,
      onJoined: () => { window.location.href = '/challenge' },
    })
  }, [user?.id])

  if (!standalone) return <div ref={ref} />

  return (
    <div className="min-h-screen" style={{ background: '#f6f6f6' }}>
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-zinc-200">
        <div className="flex items-center gap-2">
          <img src="https://www.autocaregenius.com/cdn/shop/files/v11_1.svg?v=1760731533&width=160" alt="Auto Care Genius" className="h-7 w-auto" />
          <span className="text-sm font-bold text-zinc-900">Pro Hub</span>
        </div>
        <button onClick={signOut} className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-800">
          <LogOut size={13} /> Sign out
        </button>
      </div>
      <div ref={ref} />
    </div>
  )
}
