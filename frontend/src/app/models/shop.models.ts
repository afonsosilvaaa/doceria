export interface Product {
  id: string;
  title: string;
  category: string;
  description: string;
  price: number;
  unit: string;
  image: string;
  alt: string;
  stock?: number;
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
  singleUse?: boolean;
  personal?: boolean;
  source?: 'promo' | 'primeira_compra';
  usedAt?: string | null;
}

export interface PixData {
  key: string;
  txid: string;
  amount: number;
  code: string;
  qrSvg?: string;
}

export type DeliveryMode = 'entrega' | 'retirada';

export type PaymentMethod =
  | 'pix'
  | 'mercadopago'
  | 'pix_automatico'
  | 'credito'
  | 'debito'
  | 'dinheiro';

export interface CustomerInfo {
  name: string;
  email: string;
  phone: string;
}

export interface DeliveryInfo {
  mode: DeliveryMode;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  zipCode: string;
  reference: string;
}

export interface SavedAddress {
  id: string;
  label: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  zipCode: string;
  reference: string;
}

export interface DeliveryFee {
  id: number;
  neighborhood: string;
  normalizedNeighborhood: string;
  fee: number;
  updatedAt?: string;
}

export interface DeliveryFeeTable {
  defaultFee: number;
  fees: DeliveryFee[];
}

export interface PaymentInfo {
  method: PaymentMethod;
  changeFor: number | null;
  status?: 'aguardando_pagamento' | 'pagamento_informado' | 'pago';
  checkoutUrl?: string | null;
  mpPaymentId?: string | null;
}

export interface CheckoutPayload {
  customer: CustomerInfo;
  delivery: DeliveryInfo;
  payment: PaymentInfo;
}

export interface OrderSummaryItem {
  productId: string;
  title: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderSummary {
  id: string;
  items?: OrderSummaryItem[];
  subtotal?: number;
  total: number;
  discount: number;
  deliveryFee?: number;
  donatedAmount: number;
  couponCode: string | null;
  rewardCoupon?: Coupon | null;
  customer?: CustomerInfo;
  delivery?: DeliveryInfo;
  payment?: PaymentInfo;
  pix?: PixData | null;
  status?: string;
  createdAt?: string;
  syncedWithBackend: boolean;
}
