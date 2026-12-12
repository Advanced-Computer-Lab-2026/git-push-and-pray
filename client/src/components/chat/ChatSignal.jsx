// Each bar's share of the voice level, so the wave peaks in the middle like a real voice meter.
const HEIGHTS = [6, 12, 23, 14, 32, 21, 10, 17, 6];
const WEIGHTS = [0.45, 0.7, 0.95, 0.8, 1, 0.85, 0.65, 0.75, 0.4];

/**
 * The assistant's voice wave.
 * - level (0..1): live microphone loudness while listening; the bars follow your voice.
 * - active: speech detected but no level available (e.g. the browser refused the extra audio stream).
 * - speaking: the assistant is reading a reply aloud.
 */
export default function ChatSignal({ active = false, level = 0, speaking = false }) {
  const live = level > 0;
  const state = live ? 'is-live' : speaking ? 'is-talking' : active ? 'is-speaking' : '';
  return (
    <svg className={`chat-signal ${state}`.trim()} viewBox="0 0 96 48" fill="none" aria-hidden="true">
      <rect x=".5" y=".5" width="95" height="47" rx="14" fill="var(--ink)" />
      <path d="M8 24h80" stroke="#646a70" strokeDasharray="1 3" />
      {HEIGHTS.map((height, i) => (
        <rect className="chat-signal-bar" key={i} x={21 + i * 6.4} y={(48 - height) / 2}
          width="3" height={height} rx="1.5" fill="var(--amber)"
          style={{
            animationDelay: `${i * 45}ms`,
            ...(live && { transform: `scaleY(${Math.min(1.35, 0.22 + level * WEIGHTS[i] * 1.6)})` }),
          }} />
      ))}
    </svg>
  );
}
