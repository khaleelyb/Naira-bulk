import { supabase } from './supabase_client';
import type { OrderStatus } from '../utils/orderStatus';
import type { BuyRequestStatus } from '../utils/buyRequest';
import { isAdminUsername } from '../utils/admin';
import { notifyTelegram } from './notificationService';
import { Product, User, MessageThread, Message, Theme, Announcement, AnnouncementKind } from '../types';

// ── Theme ─────────────────────────────────────────────────────────────────────
export const getTheme = (): Theme => {
    try { return (localStorage.getItem('nairabulk-theme') as Theme) || 'system'; } catch { return 'system'; }
};
export const saveTheme = (theme: Theme): void => {
    try { localStorage.setItem('nairabulk-theme', theme); } catch (e) { console.error(e); }
};

// ── Helper: map DB row → User ─────────────────────────────────────────────────
const rowToUser = (u: any): User => ({
    id: u.id,
    name: u.name,
    username: u.username,
    profilePicture: u.profile_picture,
    phone: u.phone ?? undefined,
    bio: u.bio ?? undefined,
    isVerified: u.is_verified ?? false,
    isBoosted: u.is_boosted ?? false,
    boostedUntil: u.boosted_until ?? null,
    isApprovedSeller: u.is_approved_seller ?? false,
    isAdmin: u.is_admin === true || isAdminUsername(u.username) ? true : undefined,
    email: u.email ?? undefined,
    address: u.address ?? undefined,
    telegramId: u.telegram_id ?? undefined,
    telegramUsername: u.telegram_username ?? undefined,
    referralCode: u.referral_code ?? undefined,
    referredBy: u.referred_by ?? undefined,
});

// ── Users ─────────────────────────────────────────────────────────────────────
export const getUsers = async (): Promise<User[]> => {
    try {
        const { data, error } = await supabase.from('public_profiles').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        return (data || []).map(rowToUser);
    } catch (e) { console.error('getUsers:', e); return []; }
};

export const getUser = async (userId: string): Promise<User | null> => {
    try {
        const { data, error } = await supabase
            .from('users')
            .select('*')
            .eq('id', userId)
            .single();
        if (error) throw error;
        return rowToUser(data);
    } catch (e) { console.error('getUser:', e); return null; }
};

export const updateUser = async (userId: string, updates: Partial<User>): Promise<boolean> => {
    try {
        const payload: Record<string, unknown> = {};
        if (updates.name !== undefined)             payload.name = updates.name;
        if (updates.username !== undefined)         payload.username = updates.username.trim().toLowerCase();
        if (updates.profilePicture !== undefined)   payload.profile_picture = updates.profilePicture;
        if (updates.phone !== undefined)            payload.phone = updates.phone || null;
        if (updates.bio !== undefined)              payload.bio = updates.bio || null;
        if (updates.email !== undefined)            payload.email = updates.email || null;
        if (updates.address !== undefined)          payload.address = updates.address || null;
        if (updates.telegramUsername !== undefined) payload.telegram_username = updates.telegramUsername || null;

        if (Object.keys(payload).length) {
            const { error } = await supabase.from('users').update(payload).eq('id', userId);
            if (error) throw error;
        }

        const adminUpdates: Record<string, unknown> = {};
        if (updates.isVerified !== undefined) adminUpdates.isVerified = updates.isVerified;
        if (updates.isBoosted !== undefined) adminUpdates.isBoosted = updates.isBoosted;
        if (updates.boostedUntil !== undefined) adminUpdates.boostedUntil = updates.boostedUntil;
        if (updates.isApprovedSeller !== undefined) adminUpdates.isApprovedSeller = updates.isApprovedSeller;
        if (Object.keys(adminUpdates).length) {
            const { data, error } = await supabase.rpc('admin_update_user', {
                p_user_id: userId,
                p_updates: adminUpdates,
            });
            if (error) throw error;
            if (!data) return false;
        }
        return true;
    } catch (e) { console.error('updateUser:', e); return false; }
};

// ── DELETE USER ───────────────────────────────────────────────────────────────
export const deleteUser = async (userId: string): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('admin_delete_user', { p_user_id: userId });
        if (error) throw error;
        return data === true;
    } catch (e) { console.error('deleteUser:', e); return false; }
};

// ── Products ──────────────────────────────────────────────────────────────────
const parseImages = (raw: string): string[] => {
    try { const p = JSON.parse(raw); return Array.isArray(p) ? p : [raw]; } catch { return raw ? [raw] : []; }
};

export const rowToProduct = (p: any): Product => ({
    id: p.id,
    title: p.title,
    price: p.price,
    category: p.category,
    images: parseImages(p.image),
    location: p.location,
    nationwideDelivery: p.nationwide_delivery ?? true,
    isFeatured: p.is_featured ?? false,
    status: p.status ?? 'active',
    confirmedAt: p.confirmed_at ?? null,
    expiresAt: p.expires_at ?? null,
    date: p.date,
    description: p.description,
    sellerId: p.seller_id,
});

export const getProducts = async (): Promise<Product[]> => {
    try {
        const { data, error } = await supabase.from('products').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        return (data || []).map(rowToProduct);
    } catch (e) { console.error('getProducts:', e); return []; }
};

export const createProduct = async (product: Omit<Product, 'id'>): Promise<Product | null> => {
    try {
        const { data, error } = await supabase
            .from('products')
            .insert({ title: product.title, price: product.price, category: product.category,
                image: JSON.stringify(product.images), location: product.location,
                nationwide_delivery: product.nationwideDelivery ?? true,
                is_featured: product.isFeatured ?? false,
                date: product.date, description: product.description, seller_id: product.sellerId })
            .select().single();
        if (error) throw error;
        return rowToProduct(data);
    } catch (e) { console.error('createProduct:', e); return null; }
};

export const updateProduct = async (productId: string, updates: Partial<Product>): Promise<boolean> => {
    try {
        const payload: Record<string, unknown> = {};
        if (updates.title !== undefined) payload.title = updates.title;
        if (updates.price !== undefined) payload.price = updates.price;
        if (updates.category !== undefined) payload.category = updates.category;
        if (updates.description !== undefined) payload.description = updates.description;
        if (updates.images) payload.image = JSON.stringify(updates.images);
        if (updates.location !== undefined) payload.location = updates.location;
        if (updates.nationwideDelivery !== undefined) payload.nationwide_delivery = updates.nationwideDelivery;
        if (updates.isFeatured !== undefined) payload.is_featured = updates.isFeatured;
        if (Object.keys(payload).length === 0) return true;
        const { error } = await supabase.from('products').update(payload).eq('id', productId);
        if (error) throw error;
        return true;
    } catch (e) { console.error('updateProduct:', e); return false; }
};

export const deleteProduct = async (productId: string): Promise<boolean> => {
    try {
        const { error } = await supabase.from('products').delete().eq('id', productId);
        if (error) throw error;
        return true;
    } catch (e) { console.error('deleteProduct:', e); return false; }
};

// ── Announcements ─────────────────────────────────────────────────────────────
export interface AnnouncementInput {
    title: string;
    body: string;
    kind: AnnouncementKind;
    sendTelegram: boolean;
    expiresAt: string | null;
}

const rowToAnnouncement = (a: any): Announcement => ({
    id: a.id,
    title: a.title,
    body: a.body,
    kind: (a.kind ?? 'info') as AnnouncementKind,
    sendTelegram: a.send_telegram ?? false,
    active: a.active ?? true,
    expiresAt: a.expires_at ?? null,
    createdBy: a.created_by ?? null,
    createdAt: a.created_at,
});

export const getAnnouncements = async (): Promise<Announcement[]> => {
    try {
        const { data, error } = await supabase
            .from('announcements')
            .select('*')
            .order('created_at', { ascending: false });
        if (error) throw error;
        return (data || []).map(rowToAnnouncement);
    } catch (e) { console.error('getAnnouncements:', e); return []; }
};

export const createAnnouncement = async (
    input: AnnouncementInput,
    createdBy: string
): Promise<Announcement | null> => {
    try {
        const { data, error } = await supabase
            .from('announcements')
            .insert({
                title: input.title,
                body: input.body,
                kind: input.kind,
                send_telegram: input.sendTelegram,
                active: true,
                expires_at: input.expiresAt,
                created_by: createdBy,
            })
            .select().single();
        if (error) throw error;
        return rowToAnnouncement(data);
    } catch (e) { console.error('createAnnouncement:', e); return null; }
};

export const updateAnnouncement = async (
    announcementId: string,
    updates: Partial<Announcement>
): Promise<boolean> => {
    try {
        const payload: Record<string, unknown> = {};
        if (updates.title !== undefined) payload.title = updates.title;
        if (updates.body !== undefined) payload.body = updates.body;
        if (updates.kind !== undefined) payload.kind = updates.kind;
        if (updates.active !== undefined) payload.active = updates.active;
        if (updates.expiresAt !== undefined) payload.expires_at = updates.expiresAt;
        if (!Object.keys(payload).length) return true;
        const { error } = await supabase.from('announcements').update(payload).eq('id', announcementId);
        if (error) throw error;
        return true;
    } catch (e) { console.error('updateAnnouncement:', e); return false; }
};

export const deleteAnnouncement = async (announcementId: string): Promise<boolean> => {
    try {
        const { error } = await supabase.from('announcements').delete().eq('id', announcementId);
        if (error) throw error;
        return true;
    } catch (e) { console.error('deleteAnnouncement:', e); return false; }
};

// ── Saved products ────────────────────────────────────────────────────────────
export const getSavedProductIds = async (userId: string | undefined): Promise<Set<string>> => {
    if (!userId) return new Set();
    try {
        const { data, error } = await supabase.from('saved_products').select('product_id').eq('user_id', userId);
        if (error) throw error;
        return new Set((data || []).map(i => i.product_id));
    } catch (e) { console.error(e); return new Set(); }
};
export const saveProduct = async (userId: string, productId: string): Promise<boolean> => {
    try { const { error } = await supabase.from('saved_products').insert({ user_id: userId, product_id: productId }); if (error) throw error; return true; } catch { return false; }
};
export const unsaveProduct = async (userId: string, productId: string): Promise<boolean> => {
    try { const { error } = await supabase.from('saved_products').delete().eq('user_id', userId).eq('product_id', productId); if (error) throw error; return true; } catch { return false; }
};

// ── Threads & Messages ────────────────────────────────────────────────────────
export const getThreads = async (): Promise<MessageThread[]> => {
    try {
        const { data: td, error: te } = await supabase.from('message_threads').select('*').order('last_message_timestamp', { ascending: false });
        if (te) throw te;
        return Promise.all((td || []).map(async t => {
            const { data: md, error: me } = await supabase.from('messages').select('*').eq('thread_id', t.id).order('timestamp', { ascending: true });
            if (me) throw me;
            return { id: t.id, productId: t.product_id, productTitle: t.product_title,
                participants: [t.participant1_id, t.participant2_id] as [string, string],
                messages: (md || []).map(m => ({ id: m.id, senderId: m.sender_id, text: m.text, timestamp: m.timestamp })),
                lastMessageTimestamp: t.last_message_timestamp };
        }));
    } catch (e) { console.error('getThreads:', e); return []; }
};

export const createThread = async (thread: Omit<MessageThread, 'messages'>): Promise<MessageThread | null> => {
    try {
        const { data, error } = await supabase.from('message_threads')
            .insert({ id: thread.id, product_id: thread.productId, product_title: thread.productTitle,
                participant1_id: thread.participants[0], participant2_id: thread.participants[1],
                last_message_timestamp: thread.lastMessageTimestamp })
            .select().single();
        if (error) throw error;
        return { id: data.id, productId: data.product_id, productTitle: data.product_title,
            participants: [data.participant1_id, data.participant2_id] as [string, string],
            messages: [], lastMessageTimestamp: data.last_message_timestamp };
    } catch (e) { console.error('createThread:', e); return null; }
};

export const createMessage = async (message: Message, threadId: string): Promise<Message | null> => {
    try {
        const { data, error } = await supabase.from('messages')
            .insert({ thread_id: threadId, sender_id: message.senderId, text: message.text, timestamp: message.timestamp })
            .select().single();
        if (error) throw error;
        notifyTelegram({ type: 'message', threadId, messageId: data.id });
        return { id: data.id, senderId: data.sender_id, text: data.text, timestamp: data.timestamp };
    } catch (e) { console.error('createMessage:', e); return null; }
};

export const uploadImage = async (file: File, bucket: 'products' | 'profiles', userId: string): Promise<string | null> => {
    try {
        const ext = file.name.split('.').pop();
        const name = `${Date.now()}-${Math.random().toString(36).slice(7)}.${ext}`;
        const path = `${userId}/${name}`;
        const { data, error } = await supabase.storage.from(bucket).upload(path, file);
        if (error) throw error;
        return supabase.storage.from(bucket).getPublicUrl(data.path).data.publicUrl;
    } catch (e) { console.error('uploadImage:', e); return null; }
};

// ── Buy requests (Safe Deal request-to-buy flow) ─────────────────────────────
export interface BuyRequest {
  id: string;
  productId: string | null;
  buyerId: string;
  sellerId: string;
  productTitle: string;
  amount: number;
  currency: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  buyerAddress: string;
  status: BuyRequestStatus;
  expiresAt: string;
  approvedAt: string | null;
  paymentExpiresAt: string | null;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBuyRequestInput {
  productId: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  buyerAddress: string;
}

export const mapBuyRequestRow = (r: any): BuyRequest => ({
  id: r.id,
  productId: r.product_id ?? null,
  buyerId: r.buyer_id,
  sellerId: r.seller_id,
  productTitle: r.product_title,
  amount: Number(r.amount ?? 0),
  currency: r.currency ?? 'NGN',
  buyerName: r.buyer_name ?? '',
  buyerEmail: r.buyer_email ?? '',
  buyerPhone: r.buyer_phone ?? '',
  buyerAddress: r.buyer_address ?? '',
  status: r.status,
  expiresAt: r.expires_at,
  approvedAt: r.approved_at ?? null,
  paymentExpiresAt: r.payment_expires_at ?? null,
  orderId: r.order_id ?? null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const rpcErrorMessage = (error: any, fallback: string): string => {
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  if (!message) return fallback;
  return message.replace(/^ERROR:\s*/i, '');
};

export const getBuyRequests = async (): Promise<BuyRequest[]> => {
  try {
    const { data, error } = await supabase
      .from('buy_requests')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapBuyRequestRow);
  } catch (e) { console.error('getBuyRequests:', e); return []; }
};

export const expireBuyRequests = async (): Promise<void> => {
  try {
    const { error } = await supabase.rpc('expire_buy_requests');
    if (error) console.warn('expireBuyRequests:', error.message);
  } catch (e) { console.warn('expireBuyRequests:', e); }
};

export const createBuyRequest = async (
  input: CreateBuyRequestInput
): Promise<{ request: BuyRequest | null; error: string | null }> => {
  try {
    const { data, error } = await supabase.rpc('create_buy_request', {
      p_product_id: input.productId,
      p_buyer_name: input.buyerName,
      p_buyer_email: input.buyerEmail,
      p_buyer_phone: input.buyerPhone,
      p_buyer_address: input.buyerAddress,
    });
    if (error) return { request: null, error: rpcErrorMessage(error, 'Could not send your request. Please try again.') };
    if (!data) return { request: null, error: 'Could not send your request. Please try again.' };
    const request = mapBuyRequestRow(data);
    notifyTelegram({ type: 'buy_request_created', requestId: request.id });
    return { request, error: null };
  } catch (e) {
    console.error('createBuyRequest:', e);
    return { request: null, error: 'Could not send your request. Please try again.' };
  }
};

export const respondBuyRequest = async (
  requestId: string,
  accept: boolean
): Promise<{ request: BuyRequest | null; error: string | null }> => {
  try {
    const { data, error } = await supabase.rpc('respond_buy_request', {
      p_request_id: requestId,
      p_accept: accept,
    });
    if (error) return { request: null, error: rpcErrorMessage(error, 'Could not update this request. Please try again.') };
    if (!data) return { request: null, error: 'Could not update this request. Please try again.' };
    const request = mapBuyRequestRow(data);
    notifyTelegram({ type: 'buy_request_responded', requestId: request.id });
    return { request, error: null };
  } catch (e) {
    console.error('respondBuyRequest:', e);
    return { request: null, error: 'Could not update this request. Please try again.' };
  }
};

export const cancelBuyRequest = async (
  requestId: string
): Promise<{ request: BuyRequest | null; error: string | null }> => {
  try {
    const { data, error } = await supabase.rpc('cancel_buy_request', {
      p_request_id: requestId,
    });
    if (error) return { request: null, error: rpcErrorMessage(error, 'Could not cancel this request. Please try again.') };
    if (!data) return { request: null, error: 'Could not cancel this request. Please try again.' };
    return { request: mapBuyRequestRow(data), error: null };
  } catch (e) {
    console.error('cancelBuyRequest:', e);
    return { request: null, error: 'Could not cancel this request. Please try again.' };
  }
};

// ── Orders ────────────────────────────────────────────────────────────────────
export interface Order {
  id: string;
  buyerId: string | null;
  sellerId: string | null;
  productId: string | null;
  productTitle: string;
  amount: number;
  currency: string;
  status: OrderStatus;
  korapayReference: string | null;
  buyRequestId: string | null;
  buyerEmail: string | null;
  buyerName: string | null;
  buyerPhone: string | null;
  buyerAddress: string | null;
  createdAt: string;
  updatedAt: string;
}

const rowToOrder = (o: any): Order => ({
  id: o.id,
  buyerId: o.buyer_id ?? null,
  sellerId: o.seller_id ?? null,
  productId: o.product_id ?? null,
  productTitle: o.product_title,
  amount: o.amount,
  currency: o.currency ?? 'NGN',
  status: o.status,
  korapayReference: o.korapay_reference ?? null,
  buyRequestId: o.buy_request_id ?? null,
  buyerEmail: o.buyer_email ?? null,
  buyerName: o.buyer_name ?? null,
  buyerPhone: o.buyer_phone ?? null,
  buyerAddress: o.buyer_address ?? null,
  createdAt: o.created_at,
  updatedAt: o.updated_at,
});

export const getOrders = async (): Promise<Order[]> => {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(rowToOrder);
  } catch (e) { console.error('getOrders:', e); return []; }
};

// ── Verification / boost purchases ────────────────────────────────────────────
export interface UserPurchase {
  id: string;
  userId: string;
  purpose: 'verification' | 'boost';
  boostDays: number | null;
  amount: number;
  currency: string;
  status: string;
  reference: string;
  buyerEmail: string | null;
  createdAt: string;
  completedAt: string | null;
}

const rowToPurchase = (p: any): UserPurchase => ({
  id: p.id,
  userId: p.user_id,
  purpose: p.purpose,
  boostDays: p.boost_days ?? null,
  amount: Number(p.amount ?? 0),
  currency: p.currency ?? 'NGN',
  status: p.status,
  reference: p.paystack_reference,
  buyerEmail: p.buyer_email ?? null,
  createdAt: p.created_at,
  completedAt: p.completed_at ?? null,
});

export const getPurchases = async (): Promise<UserPurchase[]> => {
  try {
    const { data, error } = await supabase
      .from('user_purchases')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(rowToPurchase);
  } catch (e) { console.error('getPurchases:', e); return []; }
};

export const updateOrderStatus = async (
  orderId: string,
  status: Order['status'],
  expectedStatus?: Order['status']
): Promise<boolean> => {
  try {
    const { data, error } = await supabase.rpc('transition_order', {
      p_order_id: orderId,
      p_next_status: status,
      p_expected_status: expectedStatus ?? null,
    });
    if (error) throw error;
    if (data === true) notifyTelegram({ type: 'order_status', orderId });
    return data === true;
  } catch (e) { console.error('updateOrderStatus:', e); return false; }
};

export const changeUserPassword = async (
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<boolean> => {
  try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    if (!user || user.id !== userId || !user.email) return false;

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInError) return false;

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return true;
  } catch (e) { console.error('changeUserPassword:', e); return false; }
};
