import './PeerTutor.css';

export default function TutorHeader({ title, subtitle }) {
  return (
    <header className="pt-header">
      <div>
        <p className="pt-kicker">Academic services / Peer tutoring</p>
        <h1>{title}</h1>
        <p className="pt-intro">{subtitle}</p>
      </div>
      <svg className="pt-book" viewBox="0 0 240 144" fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
          {[24, 16, 8, 0].map((dy) => (
            <path key={dy} transform={`translate(0 ${dy})`} fill="#242a31"
              d="M18 54 80 20 Q101 12 119 29 Q139 12 158 19 L222 52 151 93 Q136 89 120 101 Q103 90 86 94 Z" />
          ))}
          <path d="M119 29 120 101 M39 51 80 30 Q96 24 106 32 M50 58 84 39 Q95 35 105 40 M143 32 Q151 28 159 33 L197 52 M142 42 Q153 38 161 43 L184 56" />
        </g>
        <path fill="var(--amber)" d="m165 25 12 6-31 17-1-7-9 1z" />
      </svg>
    </header>
  );
}
