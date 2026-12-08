export interface ScoreboardOptions {
  call: (body: Record<string, unknown>) => Promise<unknown>
  userId?: string
  invite?: string
  day?: number | string | null
  lang?: string | null
  onJoined?: () => void
}
export function mountScoreboard(root: HTMLElement, opts: ScoreboardOptions): () => void
