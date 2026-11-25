export default function PlaceholderPage({ title, description, areas = [] }) {
  return <section className="page"><h1>{title}</h1><p>{description}</p>{areas.length > 0 && <ul>{areas.map((area) => <li key={area}>{area}</li>)}</ul>}</section>;
}
