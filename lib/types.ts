export type Product = {
  id: string;
  name: string;
  description: string;
  category: string;
  unit: string;
  price: number;
  mrp: number;
  image_url: string | null;
  variant_group?: string | null;
  brand?: string | null;
  emoji: string;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
};

export type ProductCategory = { name: string; emoji: string; sort_order: number; is_active: boolean };
export type StoreBanner = { id: string; title: string; subtitle: string; cta_label: string; category: string | null; emoji: string; theme: "mint" | "peach" | "sky" | "cream"; sort_order: number; is_active: boolean; starts_at: string | null; ends_at: string | null };
export type DeliveryWindow = { id: string; label: string; starts_at: string; ends_at: string; capacity: number; is_active: boolean; spots_remaining?: number };
export type ProductReview = { id: string; product_id: string; rating: number; review: string; created_at: string; reviewer_name?: string };

export type Address = {
  id: string;
  user_id: string;
  label: "Home" | "Work" | "Other";
  address_line: string;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
  created_at: string;
};

export type OrderStatus = "pending" | "confirmed" | "processing" | "out_for_delivery" | "delivered" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "failed" | "refund_pending" | "refunded";

export type Order = {
  id: string;
  user_id: string;
  order_number: string;
  address_id: string | null;
  delivery_name: string;
  delivery_phone: string | null;
  address_label: string;
  address_line: string;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  payment_method: "COD" | "UPI";
  payment_status: PaymentStatus;
  payment_provider: string | null;
  payment_provider_order_id: string | null;
  payment_id: string | null;
  order_status: OrderStatus;
  customer_notes: string | null;
  estimated_delivery_min: number;
  estimated_delivery_max: number;
  estimated_delivery_at: string;
  delivery_window_label?: string;
  cancelled_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_category: string;
  price: number;
  quantity: number;
  unit: string;
  line_total: number;
};

export type OrderEvent = {
  id: number;
  order_id: string;
  status: OrderStatus;
  actor_user_id: string | null;
  note: string | null;
  created_at: string;
};

export type DeliveryLocation = {
  order_id: string;
  delivery_user_id: string;
  latitude: number;
  longitude: number;
  updated_at: string;
};

export type Profile = { id: string; full_name: string; phone: string | null; role: "customer" | "admin" | "delivery" };

export type CartMap = Record<string, number>;
