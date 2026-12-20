import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Database,
  History,
  LayoutGrid,
  Lock,
  Menu,
  QrCode,
  Settings,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { api, setStaffToken, setUnauthorizedHandler } from '../lib/api.js';
import { getSocket, joinStaffRoom } from '../lib/socket.js';
import { playQrChime } from '../lib/sound.js';
import { formatShortTime } from '../lib/format.js';
import { BrandLogo } from './BrandLogo.jsx';
import { PinLockScreen } from './PinLockScreen.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { useToast } from './Toast.jsx';
import { TablesView } from '../pages/TablesView.jsx';
import { OrderWorkspace } from '../pages/OrderWorkspace.jsx';
import { LiveQrOrdersView } from '../pages/LiveQrOrdersView.jsx';
import { MenuManagerView } from '../pages/MenuManagerView.jsx';
import { QrCodesView } from '../pages/QrCodesView.jsx';
import { OrderHistoryView } from '../pages/OrderHistoryView.jsx';
import { SettingsView } from '../pages/SettingsView.jsx';

const TABS = [
  { id: 'tables', label: 'Tables & Billing', icon: LayoutGrid },
  { id: 'live_qr', label: 'Live QR Orders', icon: BellRing },
  { id: 'menu', label: 'Menu Manager', icon: UtensilsCrossed },
  { id: 'qr', label: 'QR Codes', icon: QrCode },
  { id: 'history', label: 'Order History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function PosApp() {
  const toast = useToast();
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState('tables');
  const [floor, setFloor] = useState({ indoor: [], outdoor: [], pending_qr_count: 0 });
  const [activeOrder, setActiveOrder] = useState(null);
  const [menu, setMenu] = useState([]);
  const [globalNote, setGlobalNote] = useState('');
  const [liveQrOrders, setLiveQrOrders] = useState([]);
  const [dbHealth, setDbHealth] = useState(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loadingFloor, setLoadingFloor] = useState(false);

  const activeOrderIdRef = useRef(null);
  const soundEnabledRef = useRef(true);
  useEffect(() => {
    activeOrderIdRef.current = activeOrder?.id || null;
  }, [activeOrder]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const loadFloor = useCallback(async () => {
    try {
      const f = await api.getFloor();
      setFloor(f);
    } catch (err) {
      toast.error('Sync error', err.message);
    }
  }, [toast]);

  const loadMenu = useCallback(async () => {
    try {
      const m = await api.getMenu(false);
      setMenu(m.categories || []);
      setGlobalNote(m.global_icecream_note || '');
    } catch (err) {
      toast.error('Menu load error', err.message);
    }
  }, [toast]);

  const loadLiveQr = useCallback(async () => {
    try {
      const list = await api.getLiveQrOrders();
      setLiveQrOrders(list);
    } catch {
      // silent
    }
  }, []);

  const loadHealth = useCallback(async () => {
    try {
      const h = await api.health();
      setDbHealth(h.db);
      const s = await api.getSettings();
      setSoundEnabled(s.settings?.sound_enabled !== 'false');
    } catch {
      // silent
    }
  }, []);

  // Check 4-digit Staff PIN auth status on mount
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setStaffToken('');
      setAuthenticated(false);
      setActiveOrder(null);
    });
    api
      .authStatus()
      .then((res) => {
        setAuthenticated(Boolean(res.authenticated));
      })
      .catch(() => {
        setAuthenticated(false);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  const handleLockPos = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStaffToken('');
    setAuthenticated(false);
    setActiveOrder(null);
    toast.info('POS Locked', 'Enter your 4-digit PIN to resume.');
  };

  useEffect(() => {
    if (!authenticated) return;

    loadFloor();
    loadMenu();
    loadLiveQr();
    loadHealth();

    const socket = getSocket();
    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);
    const onFloorUpdated = (nextFloor) => {
      setFloor(nextFloor);
      loadLiveQr();
    };
    const onOrderUpdated = (updatedOrder) => {
      if (activeOrderIdRef.current && updatedOrder.id === activeOrderIdRef.current) {
        setActiveOrder(updatedOrder);
      }
      loadLiveQr();
    };
    const onQrReceived = (payload) => {
      if (soundEnabledRef.current) playQrChime();
      toast.warning(
        `New QR Order · ${payload.order.table_label}`,
        `${payload.new_item_count} item${payload.new_item_count === 1 ? '' : 's'} received (${payload.order.order_number})`,
        6500
      );
      loadLiveQr();
    };
    const onMenuUpdated = () => {
      loadMenu();
    };
    const onOrderPaid = (info) => {
      if (activeOrderIdRef.current && info.order_id === activeOrderIdRef.current) {
        setActiveOrder(null);
      }
      loadHealth();
    };
    const onCleanup = () => loadHealth();

    if (socket.connected) setSocketConnected(true);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('floor_updated', onFloorUpdated);
    socket.on('order_updated', onOrderUpdated);
    socket.on('qr_order_received', onQrReceived);
    socket.on('menu_updated', onMenuUpdated);
    socket.on('order_paid', onOrderPaid);
    socket.on('cleanup_completed', onCleanup);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('floor_updated', onFloorUpdated);
      socket.off('order_updated', onOrderUpdated);
      socket.off('qr_order_received', onQrReceived);
      socket.off('menu_updated', onMenuUpdated);
      socket.off('order_paid', onOrderPaid);
      socket.off('cleanup_completed', onCleanup);
    };
  }, [authenticated, loadFloor, loadMenu, loadLiveQr, loadHealth, toast]);

  const handleOpenIndoor = async (tableNumber) => {
    setLoadingFloor(true);
    try {
      const order = await api.openOrder({ section: 'indoor', table_number: tableNumber });
      setActiveOrder(order);
      setActiveTab('tables');
      await loadFloor();
    } catch (err) {
      toast.error('Could not open table', err.message);
    } finally {
      setLoadingFloor(false);
    }
  };

  const handleNewOutdoor = async () => {
    setLoadingFloor(true);
    try {
      const order = await api.openOrder({ section: 'outdoor' });
      setActiveOrder(order);
      setActiveTab('tables');
      await loadFloor();
    } catch (err) {
      toast.error('Could not create outdoor order', err.message);
    } finally {
      setLoadingFloor(false);
    }
  };

  const handleOpenOrderById = async (orderId) => {
    try {
      const order = await api.getOrder(orderId);
      setActiveOrder(order);
      setActiveTab('tables');
    } catch (err) {
      toast.error('Could not load order', err.message);
    }
  };

  const handleTabClick = (tabId) => {
    setActiveTab(tabId);
    setMobileNavOpen(false);
    if (tabId !== 'tables') {
      setActiveOrder(null);
    }
    if (tabId === 'live_qr') loadLiveQr();
    if (tabId === 'tables') loadFloor();
  };

  const pendingQrCount = floor?.pending_qr_count || 0;

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm font-semibold text-slate-500">
        Loading Kiga Ice-cream POS...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <PinLockScreen
        onUnlocked={(token) => {
          joinStaffRoom(token);
          setAuthenticated(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)] no-print">
        <div className="flex items-center gap-4 min-w-0">
          <button
            onClick={() => {
              setActiveOrder(null);
              setActiveTab('tables');
            }}
            className="text-left shrink-0"
          >
            <BrandLogo compact />
          </button>

          {/* Desktop Nav Tabs */}
          <nav className="hidden xl:flex items-center gap-1 ml-2">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isQrBadge = tab.id === 'live_qr' && pendingQrCount > 0;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabClick(tab.id)}
                  className={`relative min-h-[40px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0F9D9A] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.id === 'history' ? 'Order History (40 Days)' : tab.label}</span>
                  {isQrBadge && (
                    <span className="ml-0.5 h-5 min-w-[20px] px-1.5 rounded-full bg-amber-400 text-amber-950 text-[10px] font-extrabold flex items-center justify-center animate-pulse tabular-nums">
                      {pendingQrCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Status Pill & Mobile Menu Toggle */}
        <div className="flex items-center gap-2.5">
          <div
            className="hidden sm:flex items-center gap-2 rounded-full bg-slate-50 border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600"
            title={dbHealth?.last_cleanup_summary || 'Local SQLite database active'}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                socketConnected ? 'bg-emerald-500' : 'bg-rose-400 animate-pulse'
              }`}
            />
            <Database className="h-3.5 w-3.5 text-slate-400" />
            <span>
              Local DB
              {dbHealth?.last_cleanup_at
                ? ` · Cleaned ${formatShortTime(dbHealth.last_cleanup_at)}`
                : ''}
            </span>
          </div>

          <ThemeToggle showLabel />

          <button
            onClick={handleLockPos}
            className="h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900 text-slate-600 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            title="Lock POS with 4-digit PIN"
          >
            <Lock className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lock</span>
          </button>

          <button
            onClick={() => setMobileNavOpen((v) => !v)}
            className="xl:hidden h-10 w-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700 relative"
            aria-label="Toggle navigation menu"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            {!mobileNavOpen && pendingQrCount > 0 && (
              <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-amber-400 text-amber-950 text-[9px] font-extrabold flex items-center justify-center animate-pulse">
                {pendingQrCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Tablet / Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="xl:hidden fixed inset-x-0 top-16 z-30 bg-white border-b border-slate-200 shadow-lg p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 no-print">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            const isQrBadge = tab.id === 'live_qr' && pendingQrCount > 0;
            return (
              <button
                key={tab.id}
                onClick={() => handleTabClick(tab.id)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 ${
                  isActive
                    ? 'bg-[#0F9D9A] text-white'
                    : 'bg-slate-50 text-slate-700 border border-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {isQrBadge && (
                  <span className="h-4 min-w-[16px] px-1 rounded-full bg-amber-400 text-amber-950 text-[10px] font-extrabold flex items-center justify-center">
                    {pendingQrCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-h-0">
        {activeTab === 'tables' && activeOrder ? (
          <OrderWorkspace
            order={activeOrder}
            menu={menu}
            globalNote={globalNote}
            onOrderChange={(updated) => setActiveOrder(updated)}
            onBack={() => {
              setActiveOrder(null);
              loadFloor();
            }}
            onSettled={() => {
              setActiveOrder(null);
              loadFloor();
              loadHealth();
            }}
          />
        ) : activeTab === 'tables' ? (
          <TablesView
            floor={floor}
            loading={loadingFloor}
            onOpenIndoor={handleOpenIndoor}
            onOpenOutdoor={handleOpenOrderById}
            onNewOutdoor={handleNewOutdoor}
          />
        ) : activeTab === 'live_qr' ? (
          <LiveQrOrdersView
            orders={liveQrOrders}
            onRefresh={loadLiveQr}
            onOpenOrder={handleOpenOrderById}
          />
        ) : activeTab === 'menu' ? (
          <MenuManagerView menu={menu} onMenuChange={loadMenu} />
        ) : activeTab === 'qr' ? (
          <QrCodesView />
        ) : activeTab === 'history' ? (
          <OrderHistoryView />
        ) : (
          <SettingsView onSettingsUpdated={loadHealth} />
        )}
      </div>
    </div>
  );
}
