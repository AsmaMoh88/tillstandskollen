export function calculateHealthScore(flags: Array<{ severity: string }>): number {
  let score = 100
  for (const f of flags) {
    switch (f.severity) {
      case 'critical': score -= 15; break
      case 'high':     score -= 8;  break
      case 'medium':   score -= 3;  break
      case 'low':      score -= 1;  break
    }
  }
  return Math.max(0, score)
}

export function healthColor(score: number) {
  if (score > 80) return 'text-green-600'
  if (score >= 50) return 'text-amber-500'
  return 'text-red-600'
}

export function healthBadgeClass(score: number) {
  if (score > 80) return 'bg-green-100 text-green-800'
  if (score >= 50) return 'bg-amber-100 text-amber-800'
  return 'bg-red-100 text-red-800'
}
