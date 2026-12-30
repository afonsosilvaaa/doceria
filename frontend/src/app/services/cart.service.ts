import { Injectable, computed, inject, signal } from '@angular/core';
import {
  CartItem,
  CheckoutPayload,
  Coupon,
  OrderSummary,
  PaymentMethod,
  Product,
  SavedAddress,
} from '../models/shop.models';
import { AuthService } from './auth.service';

export const STORE_WHATSAPP_NUMBER = '5511999990000';
export const STORE_ADDRESS = 'Rua dos Bigodes, 248 — Centro';
export const PIX_KEY = 'pagamentos@candycat.com.br';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
};

const API_BASE = 'https://doceria-al2r.onrender.com/api';
const BAG_STORAGE_KEY = 'candy_cat_bag';
const LOCAL_COUPONS_KEY = 'candy_cat_reward_coupons';
const LOCAL_ORDERS_KEY = 'candy_cat_local_orders';
const DONATION_RATE = 0.15;

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function buildLocalPixCode(amount: number, txid: string): string {
  const tlv = (id: string, val: string) => `${id}${String(val.length).padStart(2, '0')}${val}`;
  const cleanTxid = txid.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 25) || '***';
  const body =
    tlv('00', '01') +
    tlv('01', '12') +
    tlv('26', tlv('00', 'br.gov.bcb.pix') + tlv('01', PIX_KEY)) +
    tlv('52', '0000') +
    tlv('53', '986') +
    (amount > 0 ? tlv('54', amount.toFixed(2)) : '') +
    tlv('58', 'BR') +
    tlv('59', 'CANDY CAT DOCERIA') +
    tlv('60', 'SAO PAULO') +
    tlv('62', tlv('05', cleanTxid)) +
    '6304';
  return `${body}${crc16Ccitt(body)}`;
}

const DEFAULT_PRODUCTS: Product[] = [
  {
    id: 'bolo-gatinho',
    title: 'Bolo de Gatinho',
    category: 'bolos',
    description:
      'Massa leve de baunilha com recheio cremoso, orelhinhas delicadas, bigodes de chocolate e morangos frescos.',
    price: 115,
    unit: 'Inteiro (12 fatias)',
    image: 'images/bolos.jpg',
    alt: 'Bolo artesanal em formato de gatinho com cobertura de baunilha, orelhinhas e morangos frescos',
  },
  {
    id: 'caixa-brigadeiros-patinhas',
    title: 'Brigadeiros & Patinhas',
    category: 'brigadeiros',
    description:
      'Brigadeiros com orelhinhas de chocolate, pistache, macarons de patinha e biscoitos amanteigados.',
    price: 52,
    unit: 'Caixa com 12 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Prato de cerâmica com brigadeiros de chocolate e pistache, macarons de patinha e biscoitos de gato',
  },
  {
    id: 'duo-tortas-cafe',
    title: 'Tortas & Café',
    category: 'tortas',
    description:
      'Massa amanteigada, merengue maçaricado e cremes delicados para saborear ao lado de um bom café.',
    price: 24,
    unit: 'Porção individual',
    image: 'images/tortas.jpg',
    alt: 'Torta de limão com merengue, tartelete de morango e choux ao lado de uma xícara de café espresso',
  },
];

const DEFAULT_COUPONS: Coupon[] = [
  {
    code: 'MIAU10',
    description: '10% de desconto em qualquer pedido',
    type: 'percent',
    value: 10,
    minSubtotal: 0,
  },
  {
    code: 'GATO15',
    description: '15% de desconto acima de R$ 50',
    type: 'percent',
    value: 15,
    minSubtotal: 50,
  },
  {
    code: 'CANDY20',
    description: 'R$ 20 de desconto acima de R$ 80',
    type: 'fixed',
    value: 20,
    minSubtotal: 80,
  },
];

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly auth = inject(AuthService);

  readonly products = signal<Product[]>(DEFAULT_PRODUCTS);
  readonly availableCoupons = signal<Coupon[]>(DEFAULT_COUPONS);
  readonly personalCoupons = signal<Coupon[]>(this.loadLocalRewardCoupons());
  readonly items = signal<CartItem[]>(this.loadBag());
  readonly drawerOpen = signal(false);

  readonly appliedCoupon = signal<Coupon | null>(null);
  readonly couponError = signal('');
  readonly lastOrder = signal<OrderSummary | null>(null);
  readonly checkingOut = signal(false);

  readonly activePersonalCoupons = computed(() =>
    this.personalCoupons().filter((c) => !c.usedAt),
  );

  readonly itemCount = computed(() => this.items().reduce((sum, item) => sum + item.quantity, 0));

  readonly subtotal = computed(() =>
    Number(
      this.items()
        .reduce((sum, item) => sum + item.product.price * item.quantity, 0)
        .toFixed(2),
    ),
  );

  readonly discount = computed(() => {
    const coupon = this.appliedCoupon();
    const sub = this.subtotal();
    if (!coupon || sub < coupon.minSubtotal) return 0;
    const raw = coupon.type === 'percent' ? sub * (coupon.value / 100) : coupon.value;
    return Math.min(Number(raw.toFixed(2)), sub);
  });

  readonly total = computed(() => Number(Math.max(0, this.subtotal() - this.discount()).toFixed(2)));

  readonly donatedAmount = computed(() => Number((this.total() * DONATION_RATE).toFixed(2)));

  constructor() {
    void this.syncCatalogFromBackend();
    void this.refreshPersonalCoupons();
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  toggleDrawer(): void {
    this.drawerOpen.update((open) => !open);
  }

  getQuantity(productId: string): number {
    return this.items().find((i) => i.product.id === productId)?.quantity ?? 0;
  }

  addItem(product: Product): void {
    this.lastOrder.set(null);
    this.items.update((current) => {
      const existing = current.find((i) => i.product.id === product.id);
      if (existing) {
        return current.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [...current, { product, quantity: 1 }];
    });
    this.saveBag();
  }

  increment(productId: string): void {
    const item = this.items().find((i) => i.product.id === productId);
    if (item) {
      this.addItem(item.product);
    }
  }

  decrement(productId: string): void {
    this.items.update((current) =>
      current
        .map((i) => (i.product.id === productId ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0),
    );
    this.revalidateAppliedCoupon();
    this.saveBag();
  }

  removeItem(productId: string): void {
    this.items.update((current) => current.filter((i) => i.product.id !== productId));
    this.revalidateAppliedCoupon();
    this.saveBag();
  }

  async applyCoupon(rawCode: string, emailOverride?: string): Promise<boolean> {
    this.couponError.set('');
    const code = rawCode.trim().toUpperCase();
    if (!code) {
      this.couponError.set('Digite um código de cupom.');
      return false;
    }

    const subtotal = this.subtotal();
    if (subtotal <= 0) {
      this.couponError.set('Adicione doces à sacola antes de aplicar um cupom.');
      return false;
    }

    const email = (emailOverride ?? this.auth.currentUser()?.email ?? '').trim().toLowerCase() || undefined;

    try {
      const res = await fetch(`${API_BASE}/coupons/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.auth.getAuthHeaders(),
        },
        body: JSON.stringify({ code, subtotal, email }),
      });
      const data = (await res.json()) as { valid?: boolean; coupon?: Coupon; message?: string };
      if (!res.ok || !data.valid || !data.coupon) {
        this.couponError.set(data.message ?? 'Cupom inválido.');
        return false;
      }
      this.appliedCoupon.set(data.coupon);
      return true;
    } catch {
      return this.applyCouponLocally(code, subtotal);
    }
  }

  async refreshPersonalCoupons(emailOverride?: string): Promise<void> {
    const email = (emailOverride ?? this.auth.currentUser()?.email ?? '').trim().toLowerCase();
    const token = this.auth.getToken();
    if (!email && !token) return;

    try {
      const qs = email ? `?email=${encodeURIComponent(email)}` : '';
      const res = await fetch(`${API_BASE}/coupons/mine${qs}`, {
        headers: { ...this.auth.getAuthHeaders() },
      });
      if (res.ok) {
        const list = (await res.json()) as Coupon[];
        if (Array.isArray(list)) {
          this.personalCoupons.set(list);
          this.saveLocalRewardCoupons(list);
        }
      }
    } catch {
      // Mantém cupons locais se offline
    }
  }

  removeCoupon(): void {
    this.appliedCoupon.set(null);
    this.couponError.set('');
  }

  clearPersonalCoupons(): void {
    if (this.appliedCoupon()?.personal) {
      this.appliedCoupon.set(null);
    }
    this.personalCoupons.set([]);
    this.saveLocalRewardCoupons([]);
  }

  async checkout(
    details: CheckoutPayload,
  ): Promise<{ ok: boolean; order?: OrderSummary; message?: string }> {
    if (this.items().length === 0 || this.checkingOut()) {
      return { ok: false, message: 'Sua sacola está vazia.' };
    }

    this.checkingOut.set(true);
    const itemsSnapshot = this.items().map((i) => ({
      productId: i.product.id,
      title: i.product.title,
      unitPrice: i.product.price,
      quantity: i.quantity,
      lineTotal: Number((i.product.price * i.quantity).toFixed(2)),
    }));
    const subtotalSnapshot = this.subtotal();
    const discountSnapshot = this.discount();
    const totalSnapshot = this.total();
    const donatedSnapshot = this.donatedAmount();
    const couponCodeSnapshot = this.appliedCoupon()?.code ?? null;

    const payload = {
      items: this.items().map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      couponCode: couponCodeSnapshot,
      customer: details.customer,
      delivery: details.delivery,
      payment: details.payment,
    };

    try {
      const res = await fetch(`${API_BASE}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.auth.getAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const order = (await res.json()) as OrderSummary;
        const enriched: OrderSummary = { ...order, syncedWithBackend: true };
        this.lastOrder.set(enriched);
        this.clearBag();
        void this.syncCatalogFromBackend();
        void this.refreshPersonalCoupons(details.customer.email);
        return { ok: true, order: enriched };
      }
      const errData = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, message: errData.message ?? 'Não foi possível concluir o pedido.' };
    } catch {
      // Sem backend conectado: confirma o pedido localmente como demonstração.
    } finally {
      this.checkingOut.set(false);
    }

    const localId = `CC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const txid = localId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const localOrders = this.loadLocalOrders();
    const alreadyBought = localOrders.some(
      (o) => o.customer?.email?.toLowerCase() === details.customer.email.toLowerCase(),
    );
    const alreadyHasReward = this.personalCoupons().some((c) => c.source === 'primeira_compra');

    let rewardCoupon: Coupon | null = null;
    if (!alreadyBought && !alreadyHasReward) {
      rewardCoupon = {
        code: `VOLTE20-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        description: '20% de desconto — recompensa pela sua primeira compra!',
        type: 'percent',
        value: 20,
        minSubtotal: 0,
        singleUse: true,
        personal: true,
        source: 'primeira_compra',
        usedAt: null,
      };
    }

    const localOrder: OrderSummary = {
      id: localId,
      items: itemsSnapshot,
      subtotal: subtotalSnapshot,
      total: totalSnapshot,
      discount: discountSnapshot,
      donatedAmount: donatedSnapshot,
      couponCode: couponCodeSnapshot,
      rewardCoupon,
      customer: details.customer,
      delivery: details.delivery,
      payment: {
        ...details.payment,
        status: details.payment.method === 'pix' ? 'aguardando_pix' : 'aguardando_pagamento',
      },
      pix:
        details.payment.method === 'pix'
          ? {
              key: PIX_KEY,
              txid,
              amount: totalSnapshot,
              code: buildLocalPixCode(totalSnapshot, txid),
            }
          : null,
      status: 'recebido',
      createdAt: new Date().toISOString(),
      syncedWithBackend: false,
    };

    if (couponCodeSnapshot) {
      const updatedCoupons = this.personalCoupons().map((c) =>
        c.code === couponCodeSnapshot ? { ...c, usedAt: new Date().toISOString() } : c,
      );
      this.personalCoupons.set(updatedCoupons);
      this.saveLocalRewardCoupons(updatedCoupons);
    }

    if (rewardCoupon) {
      const nextCoupons = [rewardCoupon, ...this.personalCoupons()];
      this.personalCoupons.set(nextCoupons);
      this.saveLocalRewardCoupons(nextCoupons);
    }

    this.saveLocalOrders([localOrder, ...localOrders].slice(0, 20));
    this.lastOrder.set(localOrder);
    this.clearBag();
    return { ok: true, order: localOrder };
  }

  async confirmPixPayment(orderId: string): Promise<OrderSummary | null> {
    try {
      const res = await fetch(`${API_BASE}/orders/${encodeURIComponent(orderId)}/confirm-pix`, {
        method: 'PATCH',
        headers: { ...this.auth.getAuthHeaders() },
      });
      if (res.ok) {
        const updated = (await res.json()) as OrderSummary;
        const enriched: OrderSummary = { ...updated, syncedWithBackend: true };
        if (this.lastOrder()?.id === orderId) {
          this.lastOrder.set(enriched);
        }
        return enriched;
      }
    } catch {
      // Fallback local
    }

    const updatedLocal = this.loadLocalOrders().map((o) =>
      o.id === orderId
        ? {
            ...o,
            status: 'confirmado',
            payment: o.payment ? { ...o.payment, status: 'pago' as const } : undefined,
          }
        : o,
    );
    this.saveLocalOrders(updatedLocal);
    const match = updatedLocal.find((o) => o.id === orderId) ?? null;
    if (match && this.lastOrder()?.id === orderId) {
      this.lastOrder.set(match);
    }
    return match;
  }

  async fetchMyOrders(): Promise<OrderSummary[]> {
    const token = this.auth.getToken();
    if (token) {
      try {
        const res = await fetch(`${API_BASE}/orders/mine`, {
          headers: { ...this.auth.getAuthHeaders() },
        });
        if (res.ok) {
          const rows = (await res.json()) as OrderSummary[];
          return rows.map((r) => ({ ...r, syncedWithBackend: true }));
        }
      } catch {
        // Fallback local
      }
    }
    return this.loadLocalOrders();
  }

  async fetchSavedAddressesFromApi(): Promise<SavedAddress[] | null> {
    if (!this.auth.getToken()) return null;
    try {
      const res = await fetch(`${API_BASE}/addresses`, {
        headers: { ...this.auth.getAuthHeaders() },
      });
      if (!res.ok) return null;
      return (await res.json()) as SavedAddress[];
    } catch {
      return null;
    }
  }

  async deleteSavedAddressFromApi(addressId: string): Promise<boolean> {
    if (!this.auth.getToken()) return false;
    try {
      const res = await fetch(`${API_BASE}/addresses/${encodeURIComponent(addressId)}`, {
        method: 'DELETE',
        headers: { ...this.auth.getAuthHeaders() },
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  dismissOrderSummary(): void {
    this.lastOrder.set(null);
  }

  formatPrice(value: number): string {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  private clearBag(): void {
    this.items.set([]);
    this.appliedCoupon.set(null);
    this.couponError.set('');
    this.saveBag();
  }

  private applyCouponLocally(code: string, subtotal: number): boolean {
    const all = [...this.personalCoupons(), ...this.availableCoupons()];
    const coupon = all.find((c) => c.code === code);
    if (!coupon) {
      this.couponError.set('Cupom não encontrado ou expirado.');
      return false;
    }
    if (coupon.singleUse && coupon.usedAt) {
      this.couponError.set('Este cupom já foi utilizado.');
      return false;
    }
    if (subtotal < coupon.minSubtotal) {
      this.couponError.set(
        `Este cupom exige pedido mínimo de ${this.formatPrice(coupon.minSubtotal)}.`,
      );
      return false;
    }
    this.appliedCoupon.set(coupon);
    return true;
  }

  private revalidateAppliedCoupon(): void {
    const current = this.appliedCoupon();
    if (!current) return;
    if (this.subtotal() < current.minSubtotal) {
      this.appliedCoupon.set(null);
      this.couponError.set(
        `Cupom ${current.code} removido (pedido abaixo de ${this.formatPrice(current.minSubtotal)}).`,
      );
    }
  }

  private async syncCatalogFromBackend(): Promise<void> {
    try {
      const [productsRes, couponsRes] = await Promise.all([
        fetch(`${API_BASE}/products`),
        fetch(`${API_BASE}/coupons`),
      ]);
      if (productsRes.ok) {
        const products = (await productsRes.json()) as Product[];
        if (Array.isArray(products) && products.length > 0) {
          this.products.set(products);
        }
      }
      if (couponsRes.ok) {
        const coupons = (await couponsRes.json()) as Coupon[];
        if (Array.isArray(coupons) && coupons.length > 0) {
          this.availableCoupons.set(coupons);
        }
      }
    } catch {
      // Mantém o catálogo local quando o backend não estiver rodando
    }
  }

  private loadBag(): CartItem[] {
    try {
      const raw = localStorage.getItem(BAG_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as CartItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveBag(): void {
    try {
      localStorage.setItem(BAG_STORAGE_KEY, JSON.stringify(this.items()));
    } catch {
      // Ignora ambientes sem localStorage
    }
  }

  private loadLocalRewardCoupons(): Coupon[] {
    try {
      const raw = localStorage.getItem(LOCAL_COUPONS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Coupon[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveLocalRewardCoupons(coupons: Coupon[]): void {
    try {
      localStorage.setItem(LOCAL_COUPONS_KEY, JSON.stringify(coupons));
    } catch {
      // Ignora ambientes sem localStorage
    }
  }

  private loadLocalOrders(): OrderSummary[] {
    try {
      const raw = localStorage.getItem(LOCAL_ORDERS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as OrderSummary[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveLocalOrders(orders: OrderSummary[]): void {
    try {
      localStorage.setItem(LOCAL_ORDERS_KEY, JSON.stringify(orders));
    } catch {
      // Ignora ambientes sem localStorage
    }
  }
}
