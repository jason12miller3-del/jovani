import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  activeView: 'marketplace' | 'dashboard' | 'product';
  onNavigateMarketplace: (sectionId?: string) => void;
  onNavigateDashboard: () => void;
  onOpenAuth: () => void;
}

export function Navbar({
  activeView,
  onNavigateMarketplace,
  onNavigateDashboard,
  onOpenAuth,
}: NavbarProps) {
  const { user, unreadNotificationCount } = useAuth();

  return (
    <header className="sticky top-0 z-40 bg-[#FAF9F7]/95 backdrop-blur-sm border-b border-[#E6E2DA]">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigateMarketplace()}
          className="font-editorial text-2xl font-semibold tracking-tight text-[#17191C] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B3B32] rounded"
        >
          Mercer &amp; Vale
        </button>

        {/* Zone 2: 4 concise single-line text nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5D6168]"
        >
          <button
            type="button"
            onClick={() => onNavigateMarketplace('catalog')}
            className={`hover:text-[#17191C] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1 ${
              activeView === 'marketplace' ? 'text-[#17191C]' : ''
            }`}
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={() => onNavigateMarketplace('how-it-works')}
            className="hover:text-[#17191C] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => onNavigateMarketplace('about')}
            className="hover:text-[#17191C] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            About
          </button>
          <button
            type="button"
            onClick={() => onNavigateMarketplace('contact')}
            className="hover:text-[#17191C] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-1"
          >
            Contact
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={
                activeView === 'dashboard'
                  ? () => onNavigateMarketplace()
                  : onNavigateDashboard
              }
              className="px-4 py-2 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeView === 'dashboard'
                ? 'View Marketplace'
                : unreadNotificationCount > 0
                  ? `Workspace (${unreadNotificationCount})`
                  : 'Open Workspace'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1B3B32] hover:bg-[#132B24] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
