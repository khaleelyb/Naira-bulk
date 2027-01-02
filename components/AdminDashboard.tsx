import React, { useState, useMemo } from 'react';
import { Product, User, Announcement, AnnouncementKind } from '../types';
import { CATEGORIES } from '../constants';
import { getAllowedTransitions, ORDER_STATUS_LABELS } from '../utils/orderStatus';
import type { UserPurchase } from '../services/dbService';

export interface Order {
  id: string;
  buyerId: string | null;
  sellerId: string | null;
  productId: string | null;
  productTitle: string;
  amount: number;
  currency: string;
  status: 'pending' | 'processing' | 'success' | 'failed' | 'shipped' | 'delivered' | 'completed' | 'disputed' | 'cancelled';
  korapayReference: string | null;
  buyerEmail: string | null;
  buyerName: string | null;
  buyerPhone: string | null;
  buyerAddress: string | null;
  createdAt: string;
  updatedAt: string;
  phone?: string;
}

interface AdminDashboardProps {
  products: Product[];
  users: User[];
  orders: Order[];
  purchases: UserPurchase[];
  announcements: Announcement[];
  currentUser: User;
  onDeleteProduct: (id: string) => void;
  onEditProduct: (product: Product) => void;   // ← NEW
  onDeleteUser: (id: string) => void;
  onUpdateUser: (userId: string, updates: Partial<User>) => void;
  onUpdateOrderStatus: (orderId: string, status: Order['status']) => void;
  onImportProducts: (products: Omit<Product, 'id'>[]) => Promise<{ created: number; skipped: number }>;
  onCreateAnnouncement: (input: {
    title: string;
    body: string;
    kind: AnnouncementKind;
    sendTelegram: boolean;
    expiresAt: string | null;
  }) => Promise<{ ok: boolean; sent?: number; total?: number; error?: string }>;
  onToggleAnnouncement: (id: string, active: boolean) => void;
  onDeleteAnnouncement: (id: string) => void;
  onToggleFeatured: (productId: string, featured: boolean) => void;
  onBack: () => void;
}

type AdminTab = 'overview' | 'orders' | 'products' | 'announce' | 'users';

const VerifiedBadge = () => (
  <span title="Verified" className="inline-flex items-center justify-center">
    <svg className="w-4 h-4 text-blue-500" viewBox="0 0 24 24" fill="currentColor">
      <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.491 4.491 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" />
    </svg>
  </span>
);

const BoostedBadge = () => (
  <span title="Boosted / Featured" className="inline-flex items-center gap-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
      <path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5ZM18 1.5a.75.75 0 0 1 .728.568l.258 1.036c.236.94.97 1.674 1.91 1.91l1.036.258a.75.75 0 0 1 0 1.456l-1.036.258c-.94.236-1.674.97-1.91 1.91l-.258 1.036a.75.75 0 0 1-1.456 0l-.258-1.036a2.625 2.625 0 0 0-1.91-1.91l-1.036-.258a.75.75 0 0 1 0-1.456l1.036-.258a2.625 2.625 0 0 0 1.91-1.91l.258-1.036A.75.75 0 0 1 18 1.5Z" clipRule="evenodd" />
    </svg>
    TOP
  </span>
);

const StatCard: React.FC<{ label: string; value: string | number; sub?: string; color: string; icon: React.ReactNode }> = ({ label, value, sub, color, icon }) => (
  <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5 flex items-center gap-4">
    <div className={`w-12 h-12 rounded-xl ${color} flex items-center justify-center flex-shrink-0 shadow-md`}>{icon}</div>
    <div>
      <p className="text-2xl font-bold text-gray-900 dark:text-white">{value}</p>
      <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
      {sub && <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{sub}</p>}
    </div>
  </div>
);

const STATUS_STYLES: Record<string, string> = {
  pending:    'bg-yellow-50 dark:bg-yellow-900/20 text-yellow-600 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800',
  processing: 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800',
  success:    'bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 border-green-200 dark:border-green-800',
  failed:     'bg-red-50 dark:bg-red-900/20 text-red-500 dark:text-red-400 border-red-200 dark:border-red-800',
  shipped:    'bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 border-purple-200 dark:border-purple-800',
  delivered:  'bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 border-teal-200 dark:border-teal-800',
  completed:  'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800',
  disputed:   'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800',
  cancelled:  'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700',
};
const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending', processing: 'Processing', success: 'Paid',
  failed: 'Failed', shipped: 'Shipped', delivered: 'Delivered',
  completed: 'Completed', disputed: 'Disputed', cancelled: 'Cancelled',
};

const StatusBadge: React.FC<{ status: string }> = ({ status }) => (
  <span className={`inline-flex items-center text-xs font-semibold px-2.5 py-0.5 rounded-full border ${STATUS_STYLES[status] || STATUS_STYLES.pending}`}>
    {STATUS_LABELS[status] || status}
  </span>
);

const BOOST_OPTIONS = [
  { label: '1 Day', days: 1 },
  { label: '3 Days', days: 3 },
  { label: '7 Days', days: 7 },
  { label: '30 Days', days: 30 },
];

const boostUntilDate = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
};

const isStillBoosted = (user: User) => {
  if (!user.isBoosted) return false;
  if (!user.boostedUntil) return true;
  return new Date(user.boostedUntil) > new Date();
};

const formatDate = (iso: string) => {
  try {
    return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
};
const daysSince = (iso: string): number => {
  try {
    return Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
  } catch { return 0; }
};

const urgencyLabel = (days: number, status: string): { text: string; cls: string } | null => {
  if (status === 'delivered') return null;
  if (days >= 7) return { text: `${days}d — follow up!`, cls: 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800' };
  if (days >= 3) return { text: `${days}d ago`, cls: 'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800' };
  return { text: `${days}d ago`, cls: 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-700' };
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  products, users, orders, purchases, announcements, currentUser,
  onDeleteProduct, onEditProduct, onDeleteUser, onUpdateUser, onUpdateOrderStatus, onImportProducts,
  onCreateAnnouncement, onToggleAnnouncement, onDeleteAnnouncement, onToggleFeatured, onBack,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [productSearch, setProductSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [productCategoryFilter, setProductCategoryFilter] = useState('All');
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'product' | 'user'; id: string; name: string } | null>(null);
  const [boostPickerUserId, setBoostPickerUserId] = useState<string | null>(null);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [bulkCategoryChoice, setBulkCategoryChoice] = useState<string>('__auto__');
  const [importPriceIncreasePct, setImportPriceIncreasePct] = useState<number>(0);
  const [importPriceIncreaseNaira, setImportPriceIncreaseNaira] = useState<number>(0);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annKind, setAnnKind] = useState<AnnouncementKind>('info');
  const [annSendTelegram, setAnnSendTelegram] = useState(true);
  const [annExpires, setAnnExpires] = useState('');
  const [annPublishing, setAnnPublishing] = useState(false);
  const [annError, setAnnError] = useState('');
  const [annResult, setAnnResult] = useState<string | null>(null);

  const categories = useMemo(() => {
    const fromProducts = products.map(p => p.category).filter(Boolean);
    return Array.from(new Set([...CATEGORIES, ...fromProducts]));
  }, [products]);

  const filteredProducts = useMemo(() => products.filter(p => {
    const s = productSearch.toLowerCase();
    return (productCategoryFilter === 'All' || p.category === productCategoryFilter) &&
      (s === '' || p.title.toLowerCase().includes(s));
  }), [products, productSearch, productCategoryFilter]);

  const filteredUsers = useMemo(() => users.filter(u => {
    const s = userSearch.toLowerCase();
    return s === '' || u.name.toLowerCase().includes(s) || u.username.toLowerCase().includes(s);
  }), [users, userSearch]);

  const filteredOrders = useMemo(() => orders.filter(o => {
    const s = orderSearch.toLowerCase();
    const matchStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;
    const matchSearch = s === '' ||
      o.productTitle.toLowerCase().includes(s) ||
      (o.buyerName ?? '').toLowerCase().includes(s) ||
      (o.buyerEmail ?? '').toLowerCase().includes(s) ||
      (o.korapayReference ?? '').toLowerCase().includes(s);
    return matchStatus && matchSearch;
  }), [orders, orderSearch, orderStatusFilter]);

  const pendingShipment = useMemo(() => orders.filter(o => o.status === 'success'), [orders]);

  const orderRevenue = useMemo(() =>
    orders.filter(o => o.status === 'success' || o.status === 'shipped' || o.status === 'delivered')
      .reduce((s, o) => s + o.amount, 0), [orders]);
  const purchaseRevenue = useMemo(() =>
    purchases.filter(p => p.status === 'success')
      .reduce((s, p) => s + p.amount, 0), [purchases]);
  const totalRevenue = orderRevenue + purchaseRevenue;

  const topSellers = useMemo(() => {
    const c: Record<string, number> = {};
    products.forEach(p => { c[p.sellerId] = (c[p.sellerId] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([id, count]) => ({ user: users.find(u => u.id === id), count }))
      .filter(x => x.user);
  }, [products, users]);

  const categoryBreakdown = useMemo(() => {
    const c: Record<string, number> = {};
    products.forEach(p => { c[p.category] = (c[p.category] || 0) + 1; });
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [products]);

  const handleBoost = (userId: string, days: number) => {
    onUpdateUser(userId, { isBoosted: true, boostedUntil: boostUntilDate(days) });
    setBoostPickerUserId(null);
  };
  const handleRemoveBoost = (userId: string) => { onUpdateUser(userId, { isBoosted: false, boostedUntil: null }); };
  const handleToggleVerified = (user: User) => { onUpdateUser(user.id, { isVerified: !user.isVerified }); };

  const handlePublishAnnouncement = async () => {
    if (!annTitle.trim()) { setAnnError('Please add a title.'); return; }
    if (!annBody.trim()) { setAnnError('Please add a message.'); return; }
    setAnnPublishing(true);
    setAnnError('');
    setAnnResult(null);
    const result = await onCreateAnnouncement({
      title: annTitle.trim().slice(0, 80),
      body: annBody.trim().slice(0, 300),
      kind: annKind,
      sendTelegram: annSendTelegram,
      expiresAt: annExpires ? new Date(`${annExpires}T23:59:59`).toISOString() : null,
    });
    setAnnPublishing(false);
    if (!result.ok) {
      setAnnError(result.error || 'Could not publish the announcement. Please try again.');
      return;
    }
    if (annSendTelegram) {
      setAnnResult(result.total
        ? `Published — Telegram broadcast sent to ${result.sent ?? 0} of ${result.total} users.`
        : 'Published — no Telegram users to notify.');
    } else {
      setAnnResult('Published — it will show as a banner on the home page.');
    }
    setAnnTitle('');
    setAnnBody('');
    setAnnKind('info');
    setAnnSendTelegram(true);
    setAnnExpires('');
  };
  const handleDeleteConfirm = () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'product') onDeleteProduct(confirmDelete.id);
    else onDeleteUser(confirmDelete.id);
    setConfirmDelete(null);
  };

  const exportBuyersCSV = () => {
  const rows = [
    ['Order ID', 'Date', 'Product', 'Amount', 'Status', 'Buyer Name', 'Buyer Email', 'Buyer Phone', 'Buyer Address', 'Payment Ref'],
    ...orders.map(o => [
      o.id,
      new Date(o.createdAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }),
      o.productTitle,
      o.amount,
      STATUS_LABELS[o.status] ?? o.status,
      o.buyerName ?? '',
      o.buyerEmail ?? '',
      o.buyerPhone ?? '',
      o.buyerAddress ?? '',
      o.korapayReference ?? '',
    ])
  ];

  const csv = rows.map(row =>
    row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')
  ).join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `buyers-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
};
  const NEXT_STATUS: Record<string, Order['status'] | null> = {
    success: 'shipped', shipped: 'delivered', delivered: null,
    pending: null, processing: null, failed: null,
    completed: null, disputed: null, cancelled: null,
  };
  const NEXT_LABEL: Record<string, string> = {
    success: '📦 Mark as Shipped',
    shipped: '✅ Mark as Delivered',
  };

  const parsePrice = (value: unknown): number | null => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value !== 'string') return null;
    const numeric = value.replace(/[^\d.]/g, '');
    const parsed = Number(numeric);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const parseDelimitedLine = (line: string, delimiter: ',' | '\t'): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const parseMarketplaceRow = (line: string, delimiter: ',' | '\t') => {
    const cols = parseDelimitedLine(line, delimiter);
    if (delimiter === '\t') return cols;

    // Some CSV exports are not properly quoted even when title contains commas.
    // For rows shaped like: id,url,title...,price,image,image2 we recover by pattern.
    const priceIdx = cols.findIndex(c => /₦?\s*\d[\d,]*/.test(c));
    if (priceIdx > 2) {
      const title = cols.slice(2, priceIdx).join(',').trim();
      const tail = cols.slice(priceIdx + 1);
      const urls = tail.filter(c => /^https?:\/\//i.test(c.trim()));
      const image = urls[0] ?? '';
      const image2 = urls[1] ?? urls[0] ?? '';
      return [cols[0] ?? '', cols[1] ?? '', title, cols[priceIdx] ?? '', image, image2];
    }
    return cols;
  };

  const inferCategory = (rawCategory: unknown, title: string): string => {
    const explicit = String(rawCategory ?? '').trim();
    if (explicit && explicit.toLowerCase() !== 'general') return explicit;
    const bracketMatch = title.match(/\[([^\]]+)\]/);
    if (bracketMatch?.[1]) return bracketMatch[1].trim();
    const lower = title.toLowerCase();
    if (lower.includes('shoe') || lower.includes('sneaker') || lower.includes('slipper')) return 'Shoes';
    if (lower.includes('phone') || lower.includes('iphone') || lower.includes('android')) return 'Phones';
    if (lower.includes('laptop') || lower.includes('computer')) return 'Computers';
    if (lower.includes('watch')) return 'Watches';
    if (lower.includes('bag') || lower.includes('backpack')) return 'Bags';
    if (lower.includes('dress') || lower.includes('shirt') || lower.includes('fashion')) return 'Fashion';
    return 'Misc';
  };

 const normalizeMarketplaceImageUrl = (url: string): string => {
  let normalized = url
    .replace(/\/w\/\d+(\/|$)/i, '/w/400$1')
    .replace(/\/q\/\d+(\/|$)/i, '/q/75$1')
    .replace(/format\/avif/i, 'format/webp');
  normalized = normalized.replace(/\.\d{2,4}x\d{2,4}(\.(jpg|jpeg|png|webp))$/i, '.400x400$1');
  return normalized;
};

  const pickBestImageUrl = (rawCandidates: Array<unknown>): string => {
    for (const raw of rawCandidates) {
      const txt = String(raw ?? '').trim();
      if (!txt) continue;
      const match = txt.match(/https?:\/\/[^\s"']+/i);
      if (match?.[0]) return normalizeMarketplaceImageUrl(match[0]);
    }
    return '';
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMessage(null);
    setImporting(true);
    try {
      const rawText = await file.text();
      if (!rawText || rawText.length < 3) {
        setImportMessage('File is empty. Please upload CSV/TSV exported from your sheet.');
        return;
      }

      const rows = rawText.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const firstRow = rows[0] || '';
      const delimiter: ',' | '\t' = firstRow.includes('\t') ? '\t' : ',';
      const headers = parseDelimitedLine(firstRow, delimiter).map(h => h.toLowerCase().trim());
      const dataRows = rows.slice(1);

      const idx = {
        title: headers.findIndex(h => ['title', 'name', 'product_title', 'data'].includes(h)),
        price: headers.findIndex(h => ['price', 'amount', 'data6'].includes(h)),
        image: headers.findIndex(h => ['image', 'image_url', 'thumbnail', 'image2'].includes(h)),
        category: headers.findIndex(h => ['category', 'cat', 'type', 'group'].includes(h)),
      };

      const mapped: Omit<Product, 'id'>[] = dataRows.map((rowLine) => {
        const cols = parseMarketplaceRow(rowLine, delimiter);
        const title = String(cols[idx.title] ?? cols[2] ?? '').trim();
        // Prefer larger image column first (often image2/full-size), then fallback.
        const image = pickBestImageUrl([cols[5], cols[idx.image], cols[4]]);
        const price = parsePrice(cols[idx.price] ?? cols[3]);
        const adjustedPrice = price
          ? Math.max(0, Math.round((price * (1 + importPriceIncreasePct / 100)) + importPriceIncreaseNaira))
          : 0;
        const category = bulkCategoryChoice === '__auto__'
          ? inferCategory(cols[idx.category], title)
          : bulkCategoryChoice;
        return {
          title,
          price: adjustedPrice,
          category,
          images: image ? [image] : [],
          location: 'Nigeria',
          date: new Date().toISOString().slice(0, 10),
          description: title,
          sellerId: currentUser.id,
        };
      }).filter(p => p.title && p.price > 0 && p.images.length > 0);

      if (!mapped.length) {
        setImportMessage('No valid rows found. Required columns: title/name/data, price/data6, and image/image2.');
      } else {
        const result = await onImportProducts(mapped);
        setImportMessage(`Imported ${result.created} products${result.skipped > 0 ? `, skipped ${result.skipped}` : ''}.`);
      }
    } catch {
      setImportMessage('Failed to read file. Upload CSV/TSV export (not raw .xlsx binary).');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const tabs: { id: AdminTab; label: string; badge?: number }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'orders', label: 'Orders', badge: pendingShipment.length },
    { id: 'products', label: 'Products' },
    { id: 'announce', label: 'Announce' },
    { id: 'users', label: 'Users' },
  ];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">

      {/* Header */}
      <div className="bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-14">
            <div className="flex items-center gap-3">
              <button onClick={onBack} className="flex items-center gap-1.5 text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 text-sm font-medium transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" /></svg>
                Back
              </button>
              <div className="w-px h-4 bg-gray-200 dark:bg-gray-700" />
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-md bg-gradient-to-br from-red-500 to-indigo-500 flex items-center justify-center">
                  <svg className="w-3.5 h-3.5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" /></svg>
                </div>
                <span className="font-bold text-gray-900 dark:text-white text-sm">Admin Panel</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <img src={currentUser.profilePicture} alt={currentUser.name} className="w-7 h-7 rounded-full object-cover" />
              <span className="text-sm text-gray-600 dark:text-gray-400 hidden sm:block">{currentUser.name}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl mb-6 w-fit">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`relative px-5 py-2 rounded-lg text-sm font-semibold transition-all ${tab === t.id ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
              {t.label}
              {t.badge !== undefined && t.badge > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-indigo-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                  {t.badge > 9 ? '9+' : t.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* ══ OVERVIEW ══════════════════════════════════════════════════════════ */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard label="Total Listings" value={products.length} sub="All active listings" color="bg-blue-500 shadow-blue-200 dark:shadow-blue-900/40"
                icon={<svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25Z" /></svg>} />
              <StatCard label="Registered Users" value={users.length} sub="Total accounts" color="bg-indigo-500 shadow-indigo-200 dark:shadow-indigo-900/40"
                icon={<svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" /></svg>} />
              <StatCard label="Total Orders" value={orders.length} sub={`${pendingShipment.length} need shipping`} color="bg-indigo-500 shadow-indigo-200 dark:shadow-indigo-900/40"
                icon={<svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.875-7.16a60.077 60.077 0 0 0-16.836-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" /></svg>} />
              <StatCard label="Revenue" value={`₦${totalRevenue.toLocaleString()}`} sub={`Orders ₦${orderRevenue.toLocaleString()} · Badges/boosts ₦${purchaseRevenue.toLocaleString()}`} color="bg-emerald-500 shadow-emerald-200 dark:shadow-emerald-900/40"
                icon={<svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z" /></svg>} />
            </div>

            {pendingShipment.length > 0 && (
              <div className="flex items-center justify-between gap-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800/50 rounded-2xl px-5 py-4 cursor-pointer hover:bg-indigo-100 dark:hover:bg-indigo-900/20 transition-colors"
                onClick={() => setTab('orders')}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500 flex items-center justify-center flex-shrink-0">
                    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 18.75a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h6m-9 0H3.375a1.125 1.125 0 0 1-1.125-1.125V14.25m17.25 4.5a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m3 0h1.125c.621 0 1.129-.504 1.09-1.124a17.902 17.902 0 0 0-3.213-9.193 2.056 2.056 0 0 0-1.58-.86H14.25M16.5 18.75h-2.25m0-11.177v-.958c0-.568-.422-1.048-.987-1.106a48.554 48.554 0 0 0-10.026 0 1.106 1.106 0 0 0-.987 1.106v7.635m12-6.677v6.677m0 4.5v-4.5m0 0h-12" />
                    </svg>
                  </div>
                  <div>
                    <p className="font-bold text-indigo-700 dark:text-indigo-400 text-sm">{pendingShipment.length} order{pendingShipment.length !== 1 ? 's' : ''} need{pendingShipment.length === 1 ? 's' : ''} to be shipped</p>
                    <p className="text-xs text-indigo-500">Payment confirmed — tap to view and mark as shipped</p>
                  </div>
                </div>
                <svg className="w-4 h-4 text-indigo-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" /></svg>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5">
                <h3 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><span className="w-2 h-2 bg-indigo-500 rounded-full" />Top Sellers</h3>
                <div className="space-y-3">
                  {topSellers.map(({ user, count }, i) => user && (
                    <div key={user.id} className="flex items-center gap-3">
                      <span className="text-xs font-bold text-gray-300 dark:text-gray-600 w-4">#{i + 1}</span>
                      <div className="relative flex-shrink-0">
                        <img src={user.profilePicture} alt={user.name} className="w-8 h-8 rounded-full object-cover" />
                        {isStillBoosted(user) && <span className="absolute -top-1 -right-1 w-3 h-3 bg-amber-400 rounded-full border-2 border-white dark:border-gray-900" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1">
                          <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user.name}</p>
                          {user.isVerified && <VerifiedBadge />}
                        </div>
                        <p className="text-xs text-gray-400">@{user.username}</p>
                      </div>
                      <span className="text-xs font-bold bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded-full">{count} listings</span>
                    </div>
                  ))}
                  {topSellers.length === 0 && <p className="text-sm text-gray-400 text-center py-4">No sellers yet</p>}
                </div>
              </div>

              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5">
                <h3 className="font-bold text-gray-900 dark:text-white mb-4 flex items-center gap-2"><span className="w-2 h-2 bg-blue-500 rounded-full" />Top Categories</h3>
                <div className="space-y-3">
                  {categoryBreakdown.map(([cat, count]) => {
                    const pct = products.length ? Math.round((count / products.length) * 100) : 0;
                    return (
                      <div key={cat}>
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-sm text-gray-700 dark:text-gray-300 truncate flex-1 mr-2">{cat}</p>
                          <span className="text-xs font-semibold text-gray-500">{count} ({pct}%)</span>
                        </div>
                        <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                          <div className="h-full bg-gradient-to-r from-indigo-500 to-amber-400 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2"><span className="w-2 h-2 bg-emerald-500 rounded-full" />Recent Orders</h3>
                <button onClick={() => setTab('orders')} className="text-xs text-indigo-500 hover:text-indigo-600 font-semibold">View all →</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 dark:border-gray-800">
                      <th className="text-left py-2 text-xs font-semibold text-gray-400 uppercase tracking-wide">Product</th>
                      <th className="text-left py-2 text-xs font-semibold text-gray-400 uppercase tracking-wide hidden sm:table-cell">Buyer</th>
                      <th className="text-right py-2 text-xs font-semibold text-gray-400 uppercase tracking-wide">Amount</th>
                      <th className="text-right py-2 text-xs font-semibold text-gray-400 uppercase tracking-wide">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                    {orders.slice(0, 6).map(o => (
                      <tr key={o.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-gray-900 dark:text-white truncate max-w-[140px]">{o.productTitle}</p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
  <p className="text-xs text-gray-400">{formatDate(o.createdAt)}</p>
  {(() => {
    const days = daysSince(o.createdAt);
    const badge = urgencyLabel(days, o.status);
    return badge ? (
      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full border ${badge.cls}`}>
        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
        </svg>
        {badge.text}
      </span>
    ) : null;
  })()}
</div>
                        </td>
                        <td className="py-2.5 hidden sm:table-cell text-gray-500 dark:text-gray-400 text-xs">{o.buyerName ?? '—'}</td>
                        <td className="py-2.5 text-right font-semibold text-indigo-600 dark:text-indigo-400">₦{o.amount.toLocaleString()}</td>
                        <td className="py-2.5 text-right"><StatusBadge status={o.status} /></td>
                      </tr>
                    ))}
                    {orders.length === 0 && (
                      <tr><td colSpan={4} className="text-center py-8 text-gray-400 text-sm">No orders yet</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══ ORDERS ════════════════════════════════════════════════════════════ */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <button
  onClick={exportBuyersCSV}
  className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap"
>
  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
  </svg>
  Export CSV
</button>
              <div className="flex-1 relative">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
                <input type="text" placeholder="Search by product, buyer, or reference…" value={orderSearch} onChange={e => setOrderSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
              </div>
              <select value={orderStatusFilter} onChange={e => setOrderStatusFilter(e.target.value)}
                className="px-3 py-2.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-400">
                <option value="all">All Statuses</option>
                <option value="success">Paid</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
                <option value="pending">Pending</option>
                <option value="processing">Processing</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            {orderStatusFilter === 'all' && pendingShipment.length > 0 && (
              <div className="bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800/40 rounded-xl px-4 py-3 flex items-center gap-3">
                <svg className="w-5 h-5 text-indigo-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                </svg>
                <p className="text-sm text-indigo-700 dark:text-indigo-400 font-medium flex-1">
                  <strong>{pendingShipment.length}</strong> paid order{pendingShipment.length !== 1 ? 's' : ''} waiting to be shipped.
                </p>
                <button onClick={() => setOrderStatusFilter('success')} className="text-xs font-bold text-indigo-600 hover:text-indigo-700 whitespace-nowrap">Filter →</button>
              </div>
            )}

            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{filteredOrders.length} orders</span>
                <span className="text-xs text-gray-400">Total: ₦{filteredOrders.reduce((s, o) => s + (o.status !== 'failed' ? o.amount : 0), 0).toLocaleString()}</span>
              </div>
              <div>
  {(() => {
    const grouped = filteredOrders.reduce((acc, o) => {
      const dateKey = new Date(o.createdAt).toLocaleDateString('en-NG', {
        day: 'numeric', month: 'long', year: 'numeric'
      });
      if (!acc[dateKey]) acc[dateKey] = [];
      acc[dateKey].push(o);
      return acc;
    }, {} as Record<string, typeof filteredOrders>);

    const sortedKeys = Object.keys(grouped).sort(
      (a, b) => new Date(grouped[b][0].createdAt).getTime() - new Date(grouped[a][0].createdAt).getTime()
    );

    return sortedKeys.map(dateKey => (
      <div key={dateKey}>
        <div className="sticky top-14 z-10 flex items-center gap-3 px-5 py-2.5 bg-gray-50 dark:bg-gray-950 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-2">
            <svg className="w-3.5 h-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
            </svg>
            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">{dateKey}</span>
          </div>
          <div className="flex-1 h-px bg-gray-200 dark:bg-gray-800" />
          <span className="text-xs font-semibold text-gray-400">
            {grouped[dateKey].length} order{grouped[dateKey].length !== 1 ? 's' : ''}
            {' · '}₦{grouped[dateKey].reduce((s, o) => s + (o.status !== 'failed' ? o.amount : 0), 0).toLocaleString()}
          </span>
        </div>

        <div className="divide-y divide-gray-50 dark:divide-gray-800">
          {grouped[dateKey].map(o => {
            const buyer = users.find(u => u.id === o.buyerId);
            const seller = users.find(u => u.id === o.sellerId);
            const product = products.find(p => p.id === o.productId);
            const isExpanded = expandedOrderId === o.id;
            const nextStatus = NEXT_STATUS[o.status];
            return (
              <div key={o.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                <div className="px-5 py-4">
                  <div className="flex items-start gap-4">
                    <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 overflow-hidden flex-shrink-0">
                      {product?.images?.[0]
                        ? <img src={product.images[0]} alt={product.title} className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-gray-300 dark:text-gray-600">
                            <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m2.25 15.75 5.159-5.159a2.25 2.25 0 0 1 3.182 0l5.159 5.159m-1.5-1.5 1.409-1.409a2.25 2.25 0 0 1 3.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 0 0 1.5-1.5V6a1.5 1.5 0 0 0-1.5-1.5H3.75A1.5 1.5 0 0 0 2.25 6v12a1.5 1.5 0 0 0 1.5 1.5Zm10.5-11.25h.008v.008h-.008V8.25Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" /></svg>
                            <span className="text-xs font-medium">No image</span>
                          </div>
                      }
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-gray-900 dark:text-white text-base leading-snug flex items-center gap-1.5">
                            {o.productTitle}
                          </p>
                          {product && (
                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                              <span className="text-xs font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 px-2 py-0.5 rounded-full">{product.category}</span>
                              <span className="text-xs text-gray-400">#{o.id.slice(0, 8)}</span>
                            </div>
                          )}
                          <p className="text-xs text-gray-400 mt-1">{formatDate(o.createdAt)}</p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <StatusBadge status={o.status} />
                          <p className="font-bold text-indigo-600 dark:text-indigo-400 text-base">₦{o.amount.toLocaleString()}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4 mt-2 flex-wrap">
                        <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" /></svg>
                          <span>{o.buyerName ?? buyer?.name ?? 'Unknown buyer'}</span>
                        </div>
                        {o.buyerEmail && <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" /></svg><a href={`mailto:${o.buyerEmail}`} className="hover:text-indigo-500 transition-colors">{o.buyerEmail}</a></div>}
                        {o.buyerPhone && <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400"><svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 0 0 2.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 0 1-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 0 0-1.091-.852H4.5A2.25 2.25 0 0 0 2.25 4.5v2.25Z" /></svg><a href={`tel:${o.buyerPhone}`} className="hover:text-indigo-500 transition-colors">{o.buyerPhone}</a></div>}
                        {o.buyerAddress && <div className="flex items-start gap-1.5 text-xs text-gray-500 dark:text-gray-400"><svg className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" /><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z" /></svg><span>{o.buyerAddress}</span></div>}
                      </div>
                      <div className="flex items-center gap-2 mt-3 flex-wrap">
                        {nextStatus && (
                          <button onClick={() => onUpdateOrderStatus(o.id, nextStatus)} className="text-xs font-bold bg-indigo-500 hover:bg-indigo-600 text-white px-3 py-1.5 rounded-lg transition-colors shadow-sm">{NEXT_LABEL[o.status]}</button>
                        )}
                        <button onClick={() => setExpandedOrderId(isExpanded ? null : o.id)} className="text-xs font-semibold text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">{isExpanded ? 'Hide details' : 'View details'}</button>
                      </div>
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="mt-4 ml-16 bg-gray-50 dark:bg-gray-800/60 rounded-xl p-4 space-y-2 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div><p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Order ID</p><p className="font-mono text-gray-600 dark:text-gray-300 break-all">{o.id}</p></div>
                        {o.buyerPhone && <div><p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Buyer Phone</p><a href={`tel:${o.buyerPhone}`} className="text-indigo-500 hover:text-indigo-600 font-medium">{o.buyerPhone}</a></div>}
                        {o.buyerAddress && <div className="sm:col-span-2"><p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Delivery Address</p><p className="text-gray-600 dark:text-gray-300">{o.buyerAddress}</p></div>}
                        {o.korapayReference && <div><p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Payment Reference</p><p className="font-mono text-gray-600 dark:text-gray-300 break-all">{o.korapayReference}</p></div>}
                        {seller && (
                          <div>
                            <p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Seller</p>
                            <div className="flex items-center gap-2">
                              <img src={seller.profilePicture} alt={seller.name} className="w-5 h-5 rounded-full object-cover" />
                              <p className="text-gray-600 dark:text-gray-300">{seller.name} (@{seller.username})</p>
                            </div>
                            {seller.phone && (
                              <a href={`tel:${seller.phone}`} className="text-indigo-500 hover:text-indigo-600 text-xs font-medium mt-1 block">📞 {seller.phone}</a>
                            )}
                            {seller.telegramUsername && (
                              <a href={`https://t.me/${seller.telegramUsername}`} target="_blank" rel="noopener noreferrer" className="text-indigo-500 hover:text-indigo-600 text-xs font-medium mt-1 block">✈️ @{seller.telegramUsername}</a>
                            )}
                            {!seller.telegramUsername && seller.telegramId && (
                              <p className="text-gray-400 text-xs mt-1">Telegram ID: {seller.telegramId}</p>
                            )}
                          </div>
                        )}
                        <div><p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Amount</p><p className="text-gray-600 dark:text-gray-300 font-bold">₦{o.amount.toLocaleString()} {o.currency}</p></div>
                        <div><p className="text-gray-400 font-semibold uppercase tracking-wide mb-1">Last Updated</p><p className="text-gray-600 dark:text-gray-300">{formatDate(o.updatedAt)}</p></div>
                      </div>
                      <button
                        onClick={() => {
                          if (!seller?.phone) { alert('Seller phone not available'); return; }
                          const phone = seller.phone.replace(/^0/, '234').replace(/\D/g, '');
                          const text = [
                            `Hello ${seller.name},`, ``,
                            `📦 New Order Details`,
                            `Product: ${o.productTitle}`,
                            o.productId ? `🆔 Product ID: ${o.productId}` : '',
                            `Amount: ₦${o.amount.toLocaleString()}`,
                            `Status: ${STATUS_LABELS[o.status]}`, ``,
                            `👤 Buyer: ${o.buyerName ?? '—'}`,
                            o.buyerPhone ? `📞 Buyer Phone: ${o.buyerPhone}` : '',
                            o.buyerAddress ? `📍 Address: ${o.buyerAddress}` : '', ``,
                            o.korapayReference ? `💳 Payment Ref: ${o.korapayReference}` : '',
                          ].filter(Boolean).join('\n');
                          window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
                        }}
                        className="mt-3 w-full sm:w-auto text-xs font-bold bg-indigo-600 text-white px-3 py-2 rounded-lg hover:bg-indigo-700 transition-colors"
                      >
                        💬 Send to WhatsApp Seller
                      </button>
                      <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
                        <p className="text-gray-400 font-semibold uppercase tracking-wide mb-2">Allowed Status Changes</p>
                        {(() => {
                          const allowed = getAllowedTransitions(o, currentUser);
                          if (allowed.length === 0) {
                            return <p className="text-xs text-gray-400">No further status changes are possible for this order.</p>;
                          }
                          return (
                            <div className="flex flex-wrap gap-2">
                              {allowed.map(s => (
                                <button key={s} onClick={() => onUpdateOrderStatus(o.id, s)}
                                  className="px-2.5 py-1 rounded-lg font-semibold transition-colors text-xs bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:border-indigo-300 hover:text-indigo-500">
                                  {ORDER_STATUS_LABELS[s] ?? s}
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    ));
  })()}

  {filteredOrders.length === 0 && (
    <div className="text-center py-12 text-gray-400">
      <svg className="w-12 h-12 mx-auto mb-3 text-gray-200 dark:text-gray-700" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 0 0-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.875-7.16a60.077 60.077 0 0 0-16.836-1.84M7.5 14.25 5.106 5.272M6 20.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm12.75 0a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" /></svg>
      No orders found
    </div>
  )}
</div>
            </div>
          </div>
        )}

        {/* ══ PRODUCTS ══════════════════════════════════════════════════════════ */}
        {tab === 'products' && (
          <div className="space-y-4">
            {/* ── Search + category filter row ── */}
<div className="flex flex-col sm:flex-row gap-3">
  <div className="flex-1 relative">
    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
    <input type="text" placeholder="Search products..." value={productSearch} onChange={e => setProductSearch(e.target.value)}
      className="w-full pl-9 pr-4 py-2.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
  </div>
  <select value={productCategoryFilter} onChange={e => setProductCategoryFilter(e.target.value)}
    className="px-3 py-2.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-400">
    <option value="All">All Categories</option>
    {categories.map(c => <option key={c} value={c}>{c}</option>)}
  </select>
</div>

{/* ── Import card ── */}
<div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl p-5">
  <div className="flex items-center gap-2 mb-4">
    <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
      <svg className="w-4 h-4 text-blue-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" /></svg>
    </div>
    <div>
      <p className="text-sm font-bold text-gray-900 dark:text-white">Import Products</p>
      <p className="text-xs text-gray-400">CSV or TSV file · title, price, image columns required</p>
    </div>
  </div>

  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

    {/* Assign category */}
    <div>
      <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">
        Assign category
      </label>
      <select
        value={bulkCategoryChoice}
        onChange={e => setBulkCategoryChoice(e.target.value)}
        className="w-full px-3 py-2.5 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-400">
        <option value="__auto__">Auto-detect from file</option>
        {categories.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
    </div>

    {/* Price increase % */}
    <div>
      <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">
        Price markup (%)
      </label>
      <div className="flex items-center gap-2">
        <div className="flex gap-1 flex-wrap">
          {[0, 10, 25, 50].map(pct => (
            <button
              key={pct}
              type="button"
              onClick={() => setImportPriceIncreasePct(pct)}
              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors border ${
                importPriceIncreasePct === pct
                  ? 'bg-indigo-500 text-white border-indigo-500'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-indigo-300'
              }`}
            >
              {pct === 0 ? '0%' : `+${pct}%`}
            </button>
          ))}
        </div>
        <input
          type="number" min={0} max={200} step={1}
          value={importPriceIncreasePct}
          onChange={e => setImportPriceIncreasePct(Math.max(0, Math.round(Number(e.target.value))))}
          className="w-16 px-2 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-400"
          placeholder="%"
        />
      </div>
    </div>

    {/* Fixed naira markup */}
    <div>
      <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">
        Fixed markup (₦)
      </label>
      <div className="flex items-center gap-2">
        <div className="flex gap-1 flex-wrap">
          {[0, 500, 1000, 2000].map(amt => (
            <button
              key={amt}
              type="button"
              onClick={() => setImportPriceIncreaseNaira(amt)}
              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors border ${
                importPriceIncreaseNaira === amt
                  ? 'bg-indigo-500 text-white border-indigo-500'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-indigo-300'
              }`}
            >
              {amt === 0 ? '₦0' : `+₦${amt}`}
            </button>
          ))}
        </div>
        <input
          type="number" min={0} step={100}
          value={importPriceIncreaseNaira}
          onChange={e => setImportPriceIncreaseNaira(Math.max(0, Math.round(Number(e.target.value))))}
          className="w-20 px-2 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-400"
          placeholder="₦"
        />
      </div>
    </div>
  </div>

  {/* Upload button + feedback */}
  <div className="flex items-center gap-3 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800">
    <label className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold cursor-pointer transition-colors border ${
      importing
        ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 border-gray-200 dark:border-gray-700 cursor-not-allowed'
        : 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/40'
    }`}>
      {importing ? (
        <>
          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-500" />
          Importing…
        </>
      ) : (
        <>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" /></svg>
          Choose file to import
        </>
      )}
      <input type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={handleImportFile} disabled={importing} />
    </label>

    {importMessage && (
      <div className={`flex items-center gap-2 text-sm px-3 py-2 rounded-xl border ${
        importMessage.startsWith('Imported')
          ? 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
          : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 border-red-200 dark:border-red-800'
      }`}>
        {importMessage.startsWith('Imported')
          ? <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
          : <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" /></svg>
        }
        {importMessage}
      </div>
    )}
  </div>
</div>

            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-800">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{filteredProducts.length} products</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 dark:border-gray-800">
                      <th className="text-left px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Product</th>
                      <th className="text-left px-3 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide hidden md:table-cell">Seller</th>
                      <th className="text-left px-3 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide hidden lg:table-cell">Category</th>
                      <th className="text-right px-3 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Price</th>
                      <th className="text-right px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wide">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50 dark:divide-gray-800">
                    {filteredProducts.map(p => {
                      const seller = users.find(u => u.id === p.sellerId);
                      return (
                        <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-800 overflow-hidden flex-shrink-0">
                                {p.images?.[0] && <img src={p.images[0]} alt="" className="w-full h-full object-cover" />}
                              </div>
                              <div>
                                <p className="font-semibold text-gray-900 dark:text-white truncate max-w-[150px]">{p.title}</p>
                                <p className="text-xs text-gray-400">{p.date} · {p.location}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 hidden md:table-cell">
                            <div className="flex items-center gap-2">
                              {seller && <img src={seller.profilePicture} alt="" className="w-6 h-6 rounded-full object-cover" />}
                              <span className="text-gray-500 dark:text-gray-400 truncate max-w-[100px]">{seller?.name ?? '—'}</span>
                              {seller?.isVerified && <VerifiedBadge />}
                            </div>
                          </td>
                          <td className="px-3 py-3 hidden lg:table-cell">
                            <span className="text-xs bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-2 py-0.5 rounded-full">{p.category}</span>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-indigo-600 dark:text-indigo-400">₦{p.price.toLocaleString()}</td>
                          {/* ── Edit + Delete buttons ── */}
                          <td className="px-5 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => onToggleFeatured(p.id, !p.isFeatured)}
                                title={p.isFeatured ? 'Remove from featured ads' : 'Show in featured ads on home'}
                                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-all ${
                                  p.isFeatured
                                    ? 'bg-amber-400 text-amber-950 border-amber-400'
                                    : 'text-amber-500 hover:text-white hover:bg-amber-400 border-amber-200 dark:border-amber-800'
                                }`}
                              >
                                {p.isFeatured ? '★ Featured' : '☆ Feature'}
                              </button>
                              <button
                                onClick={() => onEditProduct(p)}
                                className="text-xs font-semibold text-blue-500 hover:text-white hover:bg-blue-500 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 transition-all"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => setConfirmDelete({ type: 'product', id: p.id, name: p.title })}
                                className="text-xs font-semibold text-red-500 hover:text-white hover:bg-red-500 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-800 transition-all"
                              >
                                Del
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {filteredProducts.length === 0 && <div className="text-center py-12 text-gray-400">No products found</div>}
              </div>
            </div>
          </div>
        )}

        {/* ══ ANNOUNCE ══════════════════════════════════════════════════════════ */}
        {tab === 'announce' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Compose */}
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-900/20 flex items-center justify-center flex-shrink-0">
                    <svg className="w-4 h-4 text-indigo-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 1 1 0-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 0 1-1.44-4.282m3.102.069a18.03 18.03 0 0 1-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 0 1 8.835 2.535M10.34 6.66a23.847 23.847 0 0 0 8.835-2.535m0 0A23.74 23.74 0 0 0 18.795 3m.38 1.125a23.91 23.91 0 0 1 1.014 5.395m-1.014 8.855c-.118.38-.245.754-.38 1.125m.38-1.125a23.91 23.91 0 0 0 1.014-5.395m0-3.46c.495.413.811 1.035.811 1.73 0 .695-.316 1.317-.811 1.73m0-3.46a24.347 24.347 0 0 1 0 3.46" /></svg>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900 dark:text-white">New announcement</p>
                    <p className="text-xs text-gray-400">Shows as a banner on the home page · optionally broadcast on Telegram</p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">Title</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={annTitle}
                    onChange={e => { setAnnTitle(e.target.value); setAnnError(''); }}
                    placeholder="e.g. New listings just dropped!"
                    className="w-full px-3 py-2.5 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-700 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">Message</label>
                  <textarea
                    rows={3}
                    maxLength={300}
                    value={annBody}
                    onChange={e => { setAnnBody(e.target.value); setAnnError(''); }}
                    placeholder="Write a short update, promo or ad..."
                    className="w-full px-3 py-2.5 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-700 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400 resize-none"
                  />
                  <p className="text-xs text-gray-400 mt-1 text-right">{annBody.length}/300</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">Type</label>
                  <div className="flex gap-2 flex-wrap">
                    {([
                      { key: 'info', label: '📣 Info' },
                      { key: 'promo', label: '🔥 Promo' },
                      { key: 'update', label: '🛠️ Update' },
                    ] as { key: AnnouncementKind; label: string }[]).map(k => (
                      <button
                        key={k.key}
                        type="button"
                        onClick={() => setAnnKind(k.key)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${
                          annKind === k.key
                            ? 'bg-indigo-500 text-white border-indigo-500'
                            : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-indigo-300'
                        }`}
                      >
                        {k.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-1.5">Expires (optional)</label>
                    <input
                      type="date"
                      value={annExpires}
                      onChange={e => setAnnExpires(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-gray-700 dark:text-gray-300 focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="flex items-center gap-2.5 cursor-pointer px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 w-full">
                      <input
                        type="checkbox"
                        checked={annSendTelegram}
                        onChange={e => setAnnSendTelegram(e.target.checked)}
                        className="w-4 h-4 accent-indigo-500"
                      />
                      <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">Also send on Telegram (all users)</span>
                    </label>
                  </div>
                </div>

                {annError && (
                  <p className="text-xs text-red-500 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">{annError}</p>
                )}
                {annResult && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">{annResult}</p>
                )}

                <button
                  type="button"
                  onClick={handlePublishAnnouncement}
                  disabled={annPublishing}
                  className="w-full bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-bold py-2.5 rounded-xl transition-colors disabled:opacity-50"
                >
                  {annPublishing ? 'Publishing…' : 'Publish announcement'}
                </button>
              </div>

              {/* History */}
              <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
                <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-800">
                  <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{announcements.length} announcement{announcements.length === 1 ? '' : 's'}</span>
                </div>
                {announcements.length === 0 ? (
                  <div className="text-center py-12 text-sm text-gray-400">No announcements yet</div>
                ) : (
                  <div className="divide-y divide-gray-50 dark:divide-gray-800">
                    {announcements.map(a => (
                      <div key={a.id} className="px-5 py-3.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-900 dark:text-white truncate">{a.title}</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 whitespace-pre-line line-clamp-3">{a.body}</p>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border flex-shrink-0 ${
                            a.kind === 'promo'
                              ? 'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                              : a.kind === 'update'
                                ? 'bg-teal-50 dark:bg-teal-900/20 text-teal-600 dark:text-teal-400 border-teal-200 dark:border-teal-800'
                                : 'bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 border-indigo-200 dark:border-indigo-800'
                          }`}>
                            {a.kind.toUpperCase()}
                          </span>
                        </div>
                        <div className="flex items-center flex-wrap gap-2 mt-2">
                          <span className="text-[11px] text-gray-400">{formatDate(a.createdAt)}</span>
                          {a.sendTelegram && <span className="text-[11px] text-gray-400">· ✈️ Telegram</span>}
                          {a.expiresAt && <span className="text-[11px] text-gray-400">· expires {new Date(a.expiresAt).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}</span>}
                          <span className={`text-[11px] font-semibold ${a.active ? 'text-emerald-500' : 'text-gray-400'}`}>· {a.active ? 'Active' : 'Paused'}</span>
                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleAnnouncement(a.id, !a.active)}
                              className="text-xs font-semibold text-blue-500 hover:text-white hover:bg-blue-500 px-2 py-1 rounded-lg border border-blue-200 dark:border-blue-800 transition-all"
                            >
                              {a.active ? 'Pause' : 'Resume'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteAnnouncement(a.id)}
                              className="text-xs font-semibold text-red-500 hover:text-white hover:bg-red-500 px-2 py-1 rounded-lg border border-red-200 dark:border-red-800 transition-all"
                            >
                              Del
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ══ USERS ═════════════════════════════════════════════════════════════ */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 dark:text-gray-400 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl px-4 py-3">
              <div className="flex items-center gap-1.5 font-semibold text-gray-700 dark:text-gray-300">Controls:</div>
              <div className="flex items-center gap-1.5"><VerifiedBadge /><span>= Verified (blue checkmark shown on their profile & listings)</span></div>
              <div className="flex items-center gap-1.5"><BoostedBadge /><span>= Boosted / Top seller (featured badge shown publicly)</span></div>
            </div>

            <div className="relative max-w-sm">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" /></svg>
              <input type="text" placeholder="Search users..." value={userSearch} onChange={e => setUserSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl text-gray-700 dark:text-gray-300 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-400" />
            </div>

            <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-100 dark:border-gray-800">
                <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{filteredUsers.length} users</span>
              </div>
              <div className="divide-y divide-gray-50 dark:divide-gray-800">
                {filteredUsers.map(u => {
                  const listingCount = products.filter(p => p.sellerId === u.id).length;
                  const isMe = u.id === currentUser.id;
                  const boosted = isStillBoosted(u);
                  const showBoostPicker = boostPickerUserId === u.id;
                  return (
                    <div key={u.id} className="px-3 sm:px-5 py-3 sm:py-4 hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                        <div className="relative flex-shrink-0">
                          <img src={u.profilePicture} alt={u.name} className="w-10 h-10 rounded-full object-cover" />
                          {boosted && <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-amber-400 rounded-full border-2 border-white dark:border-gray-900 flex items-center justify-center"><svg className="w-2 h-2 text-white" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" /></svg></span>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-semibold text-gray-900 dark:text-white text-sm">{u.name}</p>
                            {u.isVerified && <VerifiedBadge />}
                            {boosted && <BoostedBadge />}
                            {isMe && <span className="text-xs bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded-md font-medium">You</span>}
                          </div>
                          <p className="text-xs text-gray-400">@{u.username} · {listingCount} listing{listingCount !== 1 ? 's' : ''}</p>
                          {boosted && u.boostedUntil && (
                            <p className="text-xs text-amber-500 mt-0.5">Boosted until {new Date(u.boostedUntil).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
                          )}
                        </div>
                        {!isMe && (
                          <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                            <button onClick={() => handleToggleVerified(u)}
                              className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all ${u.isVerified ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400 hover:bg-blue-100' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-blue-300 hover:text-blue-500'}`}>
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0 1 12 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 0 1 3.498 1.307 4.491 4.491 0 0 1 1.307 3.497A4.49 4.49 0 0 1 21.75 12a4.49 4.49 0 0 1-1.549 3.397 4.491 4.491 0 0 1-1.307 3.497 4.491 4.491 0 0 1-3.497 1.307A4.49 4.49 0 0 1 12 21.75a4.49 4.49 0 0 1-3.397-1.549 4.491 4.491 0 0 1-3.497-1.307 4.491 4.491 0 0 1-1.307-3.497A4.49 4.49 0 0 1 2.25 12a4.49 4.49 0 0 1 1.549-3.397 4.491 4.491 0 0 1 1.307-3.497 4.491 4.491 0 0 1 3.497-1.307Zm7.007 6.387a.75.75 0 1 0-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 0 0-1.06 1.06l2.25 2.25a.75.75 0 0 0 1.14-.094l3.75-5.25Z" clipRule="evenodd" /></svg>
                              {u.isVerified ? 'Verified' : 'Verify'}
                            </button>
                            {boosted ? (
                              <button onClick={() => handleRemoveBoost(u.id)}
                                className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 hover:bg-amber-100 transition-all">
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" /></svg>
                                Boosted
                              </button>
                            ) : (
                              <button onClick={() => setBoostPickerUserId(showBoostPicker ? null : u.id)}
                                className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-amber-300 hover:text-amber-500 transition-all">
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path fillRule="evenodd" d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576l-2.846-.813a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 7.466 7.89l.813-2.846A.75.75 0 0 1 9 4.5Z" clipRule="evenodd" /></svg>
                                Boost
                              </button>
                            )}
                            <button onClick={() => setConfirmDelete({ type: 'user', id: u.id, name: u.name })}
                              className="flex items-center gap-1 text-xs font-semibold text-red-500 hover:text-white bg-red-50 dark:bg-red-900/20 hover:bg-red-500 dark:hover:bg-red-600 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 transition-all duration-200">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" /></svg>
                              <span className="hidden sm:inline">Delete</span>
                              <span className="sm:hidden">Del</span>
                            </button>
                          </div>
                        )}
                      </div>
                      {showBoostPicker && (
                        <div className="mt-3 ml-14 flex flex-wrap gap-2 p-3 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/50 rounded-xl">
                          <p className="w-full text-xs font-semibold text-amber-700 dark:text-amber-400 mb-1">Select boost duration:</p>
                          {BOOST_OPTIONS.map(opt => (
                            <button key={opt.days} onClick={() => handleBoost(u.id, opt.days)}
                              className="px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-500 text-white rounded-lg transition-colors shadow-sm">
                              {opt.label}
                            </button>
                          ))}
                          <button onClick={() => setBoostPickerUserId(null)} className="px-3 py-1.5 text-xs font-semibold text-gray-500 hover:text-gray-700 rounded-lg transition-colors">Cancel</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {filteredUsers.length === 0 && <div className="text-center py-12 text-gray-400">No users found</div>}
            </div>
          </div>
        )}
      </div>

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-sm p-6 border border-gray-100 dark:border-gray-800">
            <div className="w-12 h-12 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center mb-4 mx-auto">
              <svg className="w-6 h-6 text-red-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" /></svg>
            </div>
            <h3 className="text-lg font-bold text-gray-900 dark:text-white text-center mb-2">Confirm Delete</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
              Delete <span className="font-semibold text-gray-700 dark:text-gray-300">"{confirmDelete.name}"</span>? This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmDelete(null)} className="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">Cancel</button>
              <button onClick={handleDeleteConfirm} className="flex-1 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-sm font-semibold transition-colors shadow-md shadow-red-200 dark:shadow-red-900/40">Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
