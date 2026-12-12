export default function OpportunityCompass() {
  return (
    <svg className="opp-compass" viewBox="0 0 220 150" fill="none" aria-hidden="true">
      <g stroke="currentColor">
        <path opacity=".22" d="M0 75h220M110 0v150M28 140 191 10" strokeDasharray="3 5" />
        <circle cx="110" cy="75" r="62" opacity=".35" />
        <circle cx="110" cy="75" r="56" opacity=".7" strokeWidth="4" strokeDasharray="1 6.33" />
        <circle cx="110" cy="75" r="46" opacity=".5" />
      </g>
      <g className="opp-needle" strokeLinejoin="round">
        <path d="m148 36-25 51-51 27 26-52z" fill="#323940" stroke="currentColor" />
        <path d="m148 36-38 39-12-13z" fill="var(--amber)" />
        <path d="m148 36-25 51-13-12z" fill="#b28536" />
        <path d="m72 114 38-39 13 12z" fill="#747b82" />
        <circle cx="110" cy="75" r="4" fill="var(--ink)" stroke="currentColor" />
      </g>
    </svg>
  );
}
