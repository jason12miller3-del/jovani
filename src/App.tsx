import { useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { BuyerDashboard, type BuyerTab } from './components/BuyerDashboard';
import { Navbar } from './components/Navbar';
import { ProductDetailView } from './components/ProductDetailView';
import { PublicMarketplace } from './components/PublicMarketplace';
import { SellerDashboard, type SellerTab } from './components/SellerDashboard';
import { AuthProvider, useAuth } from './context/AuthContext';

function BrokerageAppShell() {
  const { user } = useAuth();
  const [view, setView] = useState<'marketplace' | 'product' | 'dashboard'>(
    'marketplace'
  );
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [buyerInitialTab, setBuyerInitialTab] = useState<BuyerTab>('overview');
  const [sellerInitialTab, setSellerInitialTab] = useState<SellerTab>('overview');
  const [chatConvId, setChatConvId] = useState<number | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authRole, setAuthRole] = useState<'SELLER' | 'BUYER'>('BUYER');

  const handleNavigateMarketplace = (sectionId?: string) => {
    setView('marketplace');
    setSelectedProductId(null);
    if (sectionId) {
      window.setTimeout(() => {
        document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenDashboard = (tabHint?: string) => {
    if (!user) {
      setAuthMode('login');
      setAuthModalOpen(true);
      return;
    }
    if (user.role === 'BUYER' && tabHint) {
      setBuyerInitialTab(tabHint as BuyerTab);
    } else if (user.role === 'SELLER' && tabHint) {
      setSellerInitialTab(tabHint as SellerTab);
    }
    setView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenAuth = (
    mode: 'login' | 'register' = 'login',
    role: 'SELLER' | 'BUYER' = 'BUYER'
  ) => {
    setAuthMode(mode);
    setAuthRole(role);
    setAuthModalOpen(true);
  };

  const handleSelectProduct = (productId: number) => {
    setSelectedProductId(productId);
    setView('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenBrokerChat = (conversationId: number) => {
    setChatConvId(conversationId);
    setBuyerInitialTab('messages');
    setView('dashboard');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-[#17191C]">
      <Navbar
        activeView={view}
        onNavigateMarketplace={handleNavigateMarketplace}
        onNavigateDashboard={() => handleOpenDashboard()}
        onOpenAuth={() => handleOpenAuth('login', 'BUYER')}
      />

      <div className="flex-1">
        {view === 'marketplace' && (
          <PublicMarketplace
            onSelectProduct={handleSelectProduct}
            onOpenAuth={handleOpenAuth}
            onNavigateDashboard={handleOpenDashboard}
          />
        )}

        {view === 'product' && selectedProductId !== null && (
          <ProductDetailView
            productId={selectedProductId}
            onBack={() => handleNavigateMarketplace('catalog')}
            onOpenAuth={handleOpenAuth}
            onOpenBrokerChat={handleOpenBrokerChat}
          />
        )}

        {view === 'dashboard' && user && (
          <>
            {user.role === 'ADMIN' && <AdminDashboard />}
            {user.role === 'SELLER' && (
              <SellerDashboard initialTab={sellerInitialTab} />
            )}
            {user.role === 'BUYER' && (
              <BuyerDashboard
                initialTab={buyerInitialTab}
                initialConversationId={chatConvId}
                onSelectProduct={handleSelectProduct}
              />
            )}
          </>
        )}

        {view === 'dashboard' && !user && (
          <div className="max-w-lg mx-auto px-6 py-20 text-center space-y-4">
            <h1 className="font-editorial text-3xl font-semibold">
              Sign in to access your brokerage workspace
            </h1>
            <button
              type="button"
              onClick={() => handleOpenAuth('login', 'BUYER')}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1B3B32] rounded-lg cursor-pointer"
            >
              Sign In
            </button>
          </div>
        )}
      </div>

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        initialRole={authRole}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={() => {
          if (view !== 'product') {
            setView('dashboard');
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrokerageAppShell />
    </AuthProvider>
  );
}
