export type UserRole = 'ADMIN' | 'SELLER' | 'BUYER';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  company: string;
  location: string;
  bio: string;
  is_active: boolean;
  created_at: string;
  submissions_count?: number;
  requests_count?: number;
}

export interface ProductImage {
  id: number;
  image_url: string;
  is_primary: number;
  sort_order: number;
}

export type AvailabilityStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'UNAVAILABLE';

export interface Product {
  id: number;
  submission_id?: number | null;
  seller_id?: number;
  seller_name?: string;
  seller_email?: string;
  seller_company?: string;
  title: string;
  short_description: string;
  description: string;
  category: string;
  price: number;
  condition_grade: string;
  provenance_notes: string;
  availability: AvailabilityStatus;
  is_published?: number;
  is_featured: number;
  broker_name?: string;
  broker_company?: string;
  broker_location?: string;
  created_at: string;
  updated_at: string;
  images: ProductImage[];
}

export type SubmissionStatus =
  | 'PENDING'
  | 'IN_NEGOTIATION'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'PUBLISHED';

export interface SellerSubmission {
  id: number;
  seller_id: number;
  seller_name?: string;
  seller_email?: string;
  seller_phone?: string;
  seller_company?: string;
  reviewed_by_admin_id: number | null;
  product_name: string;
  description: string;
  category: string;
  expected_price: number;
  agreed_price: number | null;
  commission_rate: number;
  additional_info: string;
  photos: string[];
  status: SubmissionStatus;
  admin_notes: string;
  published_product_id?: number | null;
  product_availability?: AvailabilityStatus | null;
  listed_price?: number | null;
  product_is_published?: number | null;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: number;
  admin_id: number;
  participant_id: number;
  participant_role: 'SELLER' | 'BUYER';
  subject: string;
  submission_id: number | null;
  product_id: number | null;
  participant_name?: string;
  participant_email?: string;
  participant_company?: string;
  admin_name?: string;
  admin_company?: string;
  product_title?: string | null;
  submission_title?: string | null;
  last_message?: string | null;
  last_message_at?: string | null;
  unread_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender_name: string;
  sender_role: UserRole;
  body: string;
  product_id: number | null;
  product_title?: string | null;
  product_price?: number | null;
  submission_id: number | null;
  is_read: number;
  created_at: string;
}

export type PurchaseRequestStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'NEGOTIATING'
  | 'APPROVED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface PurchaseRequest {
  id: number;
  buyer_id: number;
  buyer_name?: string;
  buyer_email?: string;
  buyer_phone?: string;
  buyer_company?: string;
  product_id: number;
  product_title: string;
  listed_price: number;
  product_category?: string;
  product_availability: AvailabilityStatus;
  product_images?: ProductImage[];
  seller_id?: number;
  seller_name?: string;
  seller_email?: string;
  broker_name?: string;
  offered_price: number;
  buyer_notes: string;
  admin_notes: string;
  status: PurchaseRequestStatus;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: number;
  purchase_request_id: number;
  product_id: number;
  product_title: string;
  product_category: string;
  buyer_id: number;
  buyer_name: string;
  buyer_email: string;
  seller_id: number;
  seller_name: string;
  seller_email: string;
  final_price: number;
  broker_commission: number;
  seller_payout: number;
  status: 'PENDING_SETTLEMENT' | 'ESCROW_FUNDED' | 'COMPLETED' | 'CANCELLED';
  notes: string;
  completed_at: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  body: string;
  type: string;
  link_tab: string;
  is_read: number;
  created_at: string;
}

export interface AdminOverviewData {
  metrics: {
    totalProducts: number;
    publishedProducts: number;
    pendingSubmissions: number;
    totalBuyers: number;
    totalSellers: number;
    pendingPurchaseRequests: number;
    completedTransactions: number;
    grossVolume: number;
    totalCommission: number;
  };
  recentMessages: Array<{
    id: number;
    conversation_id: number;
    body: string;
    is_read: number;
    created_at: string;
    sender_name: string;
    sender_role: UserRole;
    participant_role: 'SELLER' | 'BUYER';
    subject: string;
  }>;
  recentActivities: Array<{
    id: number;
    action: string;
    summary: string;
    created_at: string;
    actor_name: string | null;
    actor_role: UserRole | null;
  }>;
}

export interface SellerOverviewStats {
  totalSubmissions: number;
  pendingSubmissions: number;
  negotiatingSubmissions: number;
  acceptedSubmissions: number;
  publishedSubmissions: number;
  rejectedSubmissions: number;
  unreadMessages: number;
  unreadNotifications: number;
  completedSales: number;
  totalPayout: number;
}

export interface BuyerOverviewStats {
  wishlistCount: number;
  totalRequests: number;
  activeRequests: number;
  completedPurchases: number;
  unreadMessages: number;
  unreadNotifications: number;
}
