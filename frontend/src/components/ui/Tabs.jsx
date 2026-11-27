export function Tabs({ tabs = [], activeTab, onChange, variant = 'line', className = '' }) {
  const containerClass = variant === 'pills' ? 'tabs-pills' : 'tabs-container';

  return (
    <div className={`${containerClass} ${className}`} role="tablist">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            className={`tab-btn ${isActive ? 'tab-active' : ''}`}
            onClick={() => onChange(tab.id)}
            type="button"
          >
            {tab.icon && <span className="tab-icon">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span className={`badge ${isActive ? 'badge-primary' : 'badge-neutral'} !text-[10px] !py-0 !px-1.5`}>
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
