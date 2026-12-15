import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Box,
  ChevronRight,
  ClipboardList,
  LogOut,
  Package,
  ShieldCheck,
  Truck,
  Users,
  Zap,
} from 'lucide-react';
import { useAuth } from '../hooks/use-auth.ts';

const getApiBaseUrl = () => {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured.endsWith('/api') ? configured : `${configured}/api`;
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local')) {
    return 'http://localhost:4000/api';
  }
  return 'https://jbrelec.onrender.com/api';
};

const API_BASE = getApiBaseUrl();

interface DashboardStats {
  orders: number;
  activeDeliveries: number;
  users: number;
  products: number;
}

interface Order {
  id: string;
  orderNumber: string;
  status: string;
  total: number;
  createdAt: string;
  customer?: { name?: string };
  delivery?: { id: string; status: string };
}

interface Delivery {
  id: string;
  status: string;
  order?: { orderNumber?: string };
  assignedDeliveryBoy?: { user?: { name?: string } };
}

export function AdminDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('jbr_token');
    if (!token) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [statsRes, ordersRes, deliveriesRes] = await Promise.all([
          fetch(`${API_BASE}/admin/dashboard`, { headers }),
          fetch(`${API_BASE}/admin/orders?limit=8`, { headers }),
          fetch(`${API_BASE}/admin/live-deliveries`, { headers }),
        ]);
        if (!statsRes.ok || !ordersRes.ok || !deliveriesRes.ok) {
          throw new Error('One or more dashboard services are unavailable.');
        }
        const [statsData, ordersData, deliveriesData] = await Promise.all([
          statsRes.json(),
          ordersRes.json(),
          deliveriesRes.json(),
        ]);
        if (!cancelled) {
          setStats(statsData);
          setOrders(Array.isArray(ordersData) ? ordersData : []);
          setDeliveries(Array.isArray(deliveriesData) ? deliveriesData : []);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load dashboard data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => { cancelled = true; };
  }, []);

  function signOut() {
    logout();
    navigate('/');
  }

  const statCards = [
    { label: 'Total orders', value: stats?.orders ?? 0, icon: ClipboardList, accent: 'gold' },
    { label: 'Active deliveries', value: stats?.activeDeliveries ?? 0, icon: Truck, accent: 'green' },
    { label: 'Registered users', value: stats?.users ?? 0, icon: Users, accent: 'blue' },
    { label: 'Products live', value: stats?.products ?? 0, icon: Package, accent: 'purple' },
  ];

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <Link className="admin-brand" to="/">
          <span className="admin-brand-mark"><Zap size={18} fill="currentColor" /></span>
          <span><strong>JBR</strong> Electrical</span>
        </Link>
        <nav className="admin-nav" aria-label="Admin navigation">
          <Link className="active" to="/admin"><Box size={17} /> Overview</Link>
          <Link to="/admin/products"><Package size={17} /> Products & stock</Link>
          <a href="#recent-orders"><ClipboardList size={17} /> Orders</a>
          <a href="#live-deliveries"><Truck size={17} /> Deliveries</a>
          <Link to="/"><ShieldCheck size={17} /> View website</Link>
        </nav>
        <div className="admin-account">
          <div className="admin-avatar">{(user?.email || 'A').charAt(0).toUpperCase()}</div>
          <div><strong>{user?.role === 'STAFF' ? 'Staff account' : 'Administrator'}</strong><span>{user?.email}</span></div>
          <button type="button" onClick={signOut} aria-label="Sign out"><LogOut size={16} /></button>
        </div>
      </aside>

      <section className="admin-workspace">
        <header className="admin-topbar">
          <div>
            <span className="admin-kicker">Management console</span>
            <h1>Good day, {user?.role === 'STAFF' ? 'Team' : 'Admin'}.</h1>
          </div>
          <Link className="admin-primary-action" to="/admin/products">
            Manage products <ArrowUpRight size={16} />
          </Link>
        </header>

        {error && <div className="admin-alert">{error}</div>}

        <section className="admin-stat-grid" aria-label="Store overview">
          {statCards.map(({ label, value, icon: Icon, accent }) => (
            <article className="admin-stat-card" key={label}>
              <div className={`admin-stat-icon ${accent}`}><Icon size={20} /></div>
              <div><span>{label}</span><strong>{loading ? '—' : value.toLocaleString()}</strong></div>
            </article>
          ))}
        </section>

        <section className="admin-content-grid">
          <article className="admin-panel" id="recent-orders">
            <header>
              <div><span>Sales</span><h2>Recent orders</h2></div>
              <Link to="/admin/products">Catalogue <ChevronRight size={15} /></Link>
            </header>
            <div className="admin-table-wrap">
              {loading ? (
                <div className="admin-empty">Loading orders…</div>
              ) : orders.length === 0 ? (
                <div className="admin-empty">No customer orders yet.</div>
              ) : (
                <table className="admin-table">
                  <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead>
                  <tbody>
                    {orders.slice(0, 6).map((order) => (
                      <tr key={order.id}>
                        <td><strong>{order.orderNumber}</strong><small>{order.createdAt ? new Date(order.createdAt).toLocaleDateString() : ''}</small></td>
                        <td>{order.customer?.name || 'Website customer'}</td>
                        <td><span className={`status-pill status-${order.status.toLowerCase()}`}>{order.status}</span></td>
                        <td><strong>₹{Number(order.total || 0).toLocaleString()}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </article>

          <article className="admin-panel admin-delivery-panel" id="live-deliveries">
            <header>
              <div><span>Operations</span><h2>Live deliveries</h2></div>
              <span className="admin-live-dot">Live</span>
            </header>
            {loading ? (
              <div className="admin-empty">Loading deliveries…</div>
            ) : deliveries.length === 0 ? (
              <div className="admin-empty">
                <Truck size={26} />
                <strong>No active deliveries</strong>
                <span>New assignments will appear here.</span>
              </div>
            ) : (
              <div className="admin-delivery-list">
                {deliveries.slice(0, 5).map((delivery) => (
                  <div className="admin-delivery-row" key={delivery.id}>
                    <div className="admin-delivery-icon"><Truck size={17} /></div>
                    <div><strong>{delivery.order?.orderNumber || 'Delivery'}</strong><span>{delivery.assignedDeliveryBoy?.user?.name || 'Assigned rider'}</span></div>
                    <span className={`status-pill status-${delivery.status.toLowerCase()}`}>{delivery.status}</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>

        <section className="admin-shortcuts" aria-label="Management shortcuts">
          <Link to="/admin/products"><Package size={20} /><span><strong>Product catalogue</strong><small>Add, edit, stock and images</small></span><ChevronRight size={17} /></Link>
          <a href="#recent-orders"><ClipboardList size={20} /><span><strong>Order management</strong><small>Review customer orders</small></span><ChevronRight size={17} /></a>
          <a href="#live-deliveries"><Truck size={20} /><span><strong>Delivery control</strong><small>Track active assignments</small></span><ChevronRight size={17} /></a>
        </section>
      </section>
    </main>
  );
}
