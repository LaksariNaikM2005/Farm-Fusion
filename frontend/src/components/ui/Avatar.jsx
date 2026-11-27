export function Avatar({
  src,
  name = 'User',
  size = 'md',
  status,
  className = '',
}) {
  const getInitials = (n) => {
    if (!n) return 'U';
    const parts = n.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return n.slice(0, 2).toUpperCase();
  };

  const colors = [
    'bg-primary-dark text-primary-light border-primary/30',
    'bg-blue-900 text-blue-300 border-blue-500/30',
    'bg-amber-900 text-amber-300 border-amber-500/30',
    'bg-purple-900 text-purple-300 border-purple-500/30',
    'bg-emerald-900 text-emerald-300 border-emerald-500/30',
  ];

  const colorIndex = (name.charCodeAt(0) + (name.charCodeAt(1) || 0)) % colors.length;
  const colorClass = colors[colorIndex];

  return (
    <div className={`avatar-wrap avatar-${size} ${className}`}>
      {src ? (
        <img
          src={src}
          alt={name}
          className="w-full h-full object-cover rounded-full"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
      ) : (
        <div className={`w-full h-full rounded-full flex items-center justify-center border ${colorClass}`}>
          {getInitials(name)}
        </div>
      )}
      {status && (
        <span className={`avatar-status-dot avatar-status-${status}`} />
      )}
    </div>
  );
}
