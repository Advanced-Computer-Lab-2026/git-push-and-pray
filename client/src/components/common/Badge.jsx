export default function Badge({ children, variant = 'core', className = '' }) {
  const variantClass = `badge-${variant}`;
  return <span className={`badge ${variantClass} ${className}`}>{children}</span>;
}
