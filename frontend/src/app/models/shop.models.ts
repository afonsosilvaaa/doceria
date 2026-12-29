export interface Product {
  id: string;
  title: string;
  category: string;
  description: string;
  price: number;
  unit: string;
  image: string;
  alt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface Coupon {
  code: string;
  description: string;
  type: 'percent' | 'fixed';
  value: number;
  minSubtotal: number;
}

export interface OrderSummary {
  id: string;
  total: number;
  discount: number;
  donatedAmount: number;
  couponCode: string | null;
  syncedWithBackend: boolean;
}
