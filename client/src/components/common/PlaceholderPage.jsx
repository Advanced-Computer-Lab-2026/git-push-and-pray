export default function PlaceholderPage({ title, description, areas = [] }) {
  return <section className="page"><p className="eyebrow">Foundation route</p><h1>{title}</h1><p>{description}</p>{areas.length > 0 && <ul>{areas.map((area) => <li key={area}>{area}</li>)}</ul>}<p className="muted">This page is intentionally a placeholder. Feature behavior belongs in its own module and branch.</p></section>;
}
