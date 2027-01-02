export type ListingStatus = 'active' | 'sold' | 'unavailable';

export interface Product {
  id: string;
  title: string;
  price: number;
  category: string;
  images: string[];
  location: string;
  /** Whether the seller delivers to buyers anywhere in Nigeria. */
  nationwideDelivery?: boolean;
  /** Whether an admin highlighted this listing in the home "Featured ads" section. */
  isFeatured?: boolean;
  /** Active listings are public; sold/unavailable listings stay visible to their owner (and saved buyers). */
  status?: ListingStatus;
  /** When the listing was published or last renewed with "Still available". */
  confirmedAt?: string | null;
  /** Listings expire 14 days after confirmedAt unless renewed. */
  expiresAt?: string | null;
  date: string;
  description: string;
  sellerId: string;
}

export type AnnouncementKind = 'info' | 'promo' | 'update';

export interface Announcement {
  id: string;
  title: string;
  body: string;
  kind: AnnouncementKind;
  sendTelegram: boolean;
  active: boolean;
  expiresAt: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface User {
  id: string;
  name: string;
  username: string;
  profilePicture: string;
  phone?: string;
  bio?: string;
  isAdmin?: boolean;
  isVerified?: boolean;
  isBoosted?: boolean;
  boostedUntil?: string | null;
  isApprovedSeller?: boolean;
  email?: string;
  address?: string;
  /** Set for accounts created/signed in through the Telegram Mini App. */
  telegramId?: number;
  telegramUsername?: string;
  /** Personal code used in share links to reward referrals. */
  referralCode?: string;
  /** Set when this account was created from someone else's referral link. */
  referredBy?: string;
}

export type Theme = 'light' | 'dark' | 'system';

export interface Message {
  id: string;
  senderId: string;
  text: string;
  timestamp: number;
}

export interface MessageThread {
  id: string;
  productId: string;
  productTitle: string;
  participants: [string, string];
  messages: Message[];
  lastMessageTimestamp: number;
}

export type Page =
  | 'home'
  | 'saved'
  | 'messages'
  | 'profile'
  | 'edit-profile'
  | 'admin'
  | 'seller-orders'
  | 'orders';
