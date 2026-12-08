/**
 * Klecks, the app's mascot: a friendly ink blot. Moods: happy (default), listen (recording),
 * think (AI Analysis at work), cheer (coin earned, done), sleep (nothing here yet).
 */
export type Mood = 'happy' | 'listen' | 'think' | 'cheer' | 'sleep';

export function Mascot({ mood = 'happy', size = 96, className = '' }: { mood?: Mood; size?: number; className?: string }) {
  const closed = mood === 'listen' || mood === 'sleep';
  const look = mood === 'think' ? { x: 1.6, y: -2 } : { x: 0, y: 0 };
  return <svg className={`hs-mascot m-${mood} ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    <defs>
      <linearGradient id="hs-mascot-body" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor="#2ccfc0" /><stop offset="1" stopColor="#119e93" /></linearGradient>
    </defs>
    {mood === 'listen' && <g className="m-waves" fill="none" stroke="#ffc83d" strokeWidth="3.2" strokeLinecap="round"><path d="M10 56q-5 8 0 16" /><path d="M4 50q-8 14 0 28" /><path d="M90 56q5 8 0 16" /><path d="M96 50q8 14 0 28" /></g>}
    {mood === 'think' && <g className="m-bubbles" fill="#ffc83d"><circle cx="80" cy="26" r="3" /><circle cx="88" cy="16" r="4.5" /><circle cx="94" cy="5" r="3.2" /></g>}
    {mood === 'cheer' && <g className="m-sparks" fill="#ffc83d"><path d="M14 22l2.4 5.6 5.6 2.4-5.6 2.4-2.4 5.6-2.4-5.6-5.6-2.4 5.6-2.4z" /><path d="M86 14l2 4.6 4.6 2-4.6 2-2 4.6-2-4.6-4.6-2 4.6-2z" /><circle cx="90" cy="44" r="2.6" /></g>}
    <g className="m-body">
      <path d="M50 7C47 12 19 41 19 63a31 31 0 0 0 62 0C81 41 53 12 50 7Z" fill="url(#hs-mascot-body)" />
      <ellipse cx="36" cy="47" rx="5" ry="8" fill="#fff" opacity=".28" transform="rotate(25 36 47)" />
      {closed
        ? <g fill="none" stroke="#22201f" strokeWidth="3" strokeLinecap="round"><path d="M33 63q5 4 10 0" /><path d="M57 63q5 4 10 0" /></g>
        : <g><ellipse cx="38" cy="61" rx="7" ry="8" fill="#fff" /><ellipse cx="62" cy="61" rx="7" ry="8" fill="#fff" />
          <circle cx={39 + look.x} cy={62 + look.y} r="3.8" fill="#22201f" /><circle cx={63 + look.x} cy={62 + look.y} r="3.8" fill="#22201f" /></g>}
      <ellipse cx="29" cy="73" rx="5" ry="3" fill="#ff8fa3" opacity=".75" /><ellipse cx="71" cy="73" rx="5" ry="3" fill="#ff8fa3" opacity=".75" />
      {mood === 'cheer' ? <path d="M42 73q8 11 16 0z" fill="#22201f" />
        : mood === 'think' ? <path d="M46 76h8" stroke="#22201f" strokeWidth="3" strokeLinecap="round" />
        : mood === 'sleep' ? <ellipse cx="50" cy="76" rx="3" ry="2.4" fill="#22201f" />
        : <path d="M43 73q7 7 14 0" fill="none" stroke="#22201f" strokeWidth="3" strokeLinecap="round" />}
    </g>
  </svg>;
}
