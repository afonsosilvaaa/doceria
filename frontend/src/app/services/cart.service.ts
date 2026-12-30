import { Injectable, computed, inject, signal } from '@angular/core';
import {
  CartItem,
  CheckoutPayload,
  Coupon,
  DeliveryMode,
  OrderSummary,
  PaymentMethod,
  Product,
  SavedAddress,
} from '../models/shop.models';
import { AuthService } from './auth.service';

export const STORE_WHATSAPP_NUMBER = '5511999990000';
export const STORE_ADDRESS = 'Rua dos Bigodes, 248 — Centro';

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix direto',
  mercadopago: 'Cartão ou Pix automático (Mercado Pago)',
  pix_automatico: 'Pix automático (Mercado Pago)',
  credito: 'Cartão de crédito',
  debito: 'Cartão de débito',
  dinheiro: 'Dinheiro',
};

export const API_BASE = 'https://doceria-al2r.onrender.com/api';
const BAG_STORAGE_KEY = 'candy_cat_bag';
const LOCAL_COUPONS_KEY = 'candy_cat_reward_coupons';
const LOCAL_ORDERS_KEY = 'candy_cat_local_orders';
const DONATION_RATE = 0.15;

// Catálogo local usado como fallback quando o backend está indisponível.
// Mantenha os mesmos produtos e preços de backend/src/data/catalog.js.
const DEFAULT_PRODUCTS: Product[] = [
  // Brownies
  {
    id: 'brownie-chocolate',
    title: 'Brownie de Chocolate',
    category: 'brownies',
    description:
      'Massa intensa de chocolate meio amargo, com casquinha crocante e centro macio e úmido.',
    price: 8,
    unit: 'Unidade (70 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Brownie artesanal de chocolate da Candy Cat',
  },
  {
    id: 'brownie-ninho',
    title: 'Brownie de Ninho',
    category: 'brownies',
    description:
      'Brownie macio de chocolate com recheio cremoso de leite Ninho e finalização de chocolate branco.',
    price: 9,
    unit: 'Unidade (70 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Brownie artesanal de leite Ninho da Candy Cat',
  },
  {
    id: 'brownie-morango',
    title: 'Brownie de Morango',
    category: 'brownies',
    description:
      'Brownie de chocolate com recheio cremoso de morango e pedacinhos de morango fresco.',
    price: 9.5,
    unit: 'Unidade (70 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Brownie artesanal de morango da Candy Cat',
  },

  // Bolos de pote
  {
    id: 'bolo-pote-chocolate',
    title: 'Bolo de Pote de Chocolate',
    category: 'bolos-de-pote',
    description:
      'Camadas de bolo fofinho de chocolate com recheio cremoso de chocolate meio amargo.',
    price: 16,
    unit: 'Pote (250 ml)',
    image: 'images/bolos.jpg',
    alt: 'Bolo de pote de chocolate da Candy Cat',
  },
  {
    id: 'bolo-pote-ninho',
    title: 'Bolo de Pote de Ninho',
    category: 'bolos-de-pote',
    description:
      'Bolo amanteigado com creme de leite Ninho e finalização de leite em pó.',
    price: 17,
    unit: 'Pote (250 ml)',
    image: 'images/bolos.jpg',
    alt: 'Bolo de pote de leite Ninho da Candy Cat',
  },
  {
    id: 'bolo-pote-morango',
    title: 'Bolo de Pote de Morango',
    category: 'bolos-de-pote',
    description:
      'Bolo de baunilha com creme de morango e pedaços de morango fresco.',
    price: 17,
    unit: 'Pote (250 ml)',
    image: 'images/bolos.jpg',
    alt: 'Bolo de pote de morango da Candy Cat',
  },

  // Docinhos
  {
    id: 'docinho-chocolate',
    title: 'Docinhos de Chocolate',
    category: 'docinhos',
    description:
      'Brigadeiros gourmet de chocolate meio amargo, feitos à mão e finalizados com granulado.',
    price: 18,
    unit: 'Caixa com 6 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Caixa de docinhos de chocolate da Candy Cat',
  },
  {
    id: 'docinho-ninho',
    title: 'Docinhos de Ninho',
    category: 'docinhos',
    description:
      'Docinhos cremosos de leite Ninho enrolados em leite em pó.',
    price: 19,
    unit: 'Caixa com 6 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Caixa de docinhos de leite Ninho da Candy Cat',
  },
  {
    id: 'docinho-morango',
    title: 'Docinhos de Morango',
    category: 'docinhos',
    description:
      'Docinhos de chocolate branco com recheio de morango e finalização rosada.',
    price: 19,
    unit: 'Caixa com 6 unidades',
    image: 'images/brigadeiros.jpg',
    alt: 'Caixa de docinhos de morango da Candy Cat',
  },

  // Palha italiana
  {
    id: 'palha-italiana-chocolate',
    title: 'Palha Italiana de Chocolate',
    category: 'palha-italiana',
    description:
      'Quadradinhos de palha italiana com chocolate meio amargo e pedaços de biscoito crocante.',
    price: 16,
    unit: 'Caixa com 4 unidades',
    image: 'images/tortas.jpg',
    alt: 'Palha italiana de chocolate da Candy Cat',
  },
  {
    id: 'palha-italiana-ninho',
    title: 'Palha Italiana de Ninho',
    category: 'palha-italiana',
    description:
      'Palha italiana cremosa de leite Ninho com biscoito crocante e finalização de leite em pó.',
    price: 17,
    unit: 'Caixa com 4 unidades',
    image: 'images/tortas.jpg',
    alt: 'Palha italiana de leite Ninho da Candy Cat',
  },
  {
    id: 'palha-italiana-morango',
    title: 'Palha Italiana de Morango',
    category: 'palha-italiana',
    description:
      'Palha italiana com chocolate branco, morango e pedaços de biscoito crocante.',
    price: 17,
    unit: 'Caixa com 4 unidades',
    image: 'images/tortas.jpg',
    alt: 'Palha italiana de morango da Candy Cat',
  },

  // Trufas
  {
    id: 'trufa-chocolate',
    title: 'Trufa de Chocolate',
    category: 'trufas',
    description:
      'Trufa artesanal de chocolate meio amargo com recheio cremoso e cacau polvilhado.',
    price: 6.5,
    unit: 'Unidade (30 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Trufa artesanal de chocolate da Candy Cat',
  },
  {
    id: 'trufa-ninho',
    title: 'Trufa de Ninho',
    category: 'trufas',
    description:
      'Trufa de chocolate branco com recheio cremoso de leite Ninho.',
    price: 7,
    unit: 'Unidade (30 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Trufa artesanal de leite Ninho da Candy Cat',
  },
  {
    id: 'trufa-morango',
    title: 'Trufa de Morango',
    category: 'trufas',
    description:
      'Trufa de chocolate ao leite com recheio cremoso de morango.',
    price: 7,
    unit: 'Unidade (30 g)',
    image: 'images/brigadeiros.jpg',
    alt: 'Trufa artesanal de morango da Candy Cat',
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
        status: 'aguardando_pagamento',
      },
      pix: null,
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

  async notifyPixPayment(
    order: OrderSummary,
  ): Promise<{ ok: boolean; order?: OrderSummary; message?: string }> {
    const markLocally = (): OrderSummary => {
      const updated: OrderSummary = {
        ...order,
        payment: {
          method: order.payment?.method ?? 'pix',
          changeFor: order.payment?.changeFor ?? null,
          ...order.payment,
          status: 'pagamento_informado',
        },
      };
      this.updateLocalOrder(updated);
      return updated;
    };

    if (!order.syncedWithBackend) {
      return { ok: true, order: markLocally() };
    }

    try {
      const res = await fetch(`${API_BASE}/orders/${encodeURIComponent(order.id)}/notify-pix`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...this.auth.getAuthHeaders(),
        },
        body: JSON.stringify({ email: order.customer?.email ?? '' }),
      });
      const data = (await res.json().catch(() => ({}))) as OrderSummary & { message?: string };
      if (!res.ok) {
        return { ok: false, message: data.message ?? 'Não foi possível avisar a loja agora.' };
      }
      const updated: OrderSummary = { ...data, syncedWithBackend: true };
      this.updateLocalOrder(updated);
      return { ok: true, order: updated };
    } catch {
      return {
        ok: false,
        message: 'Não foi possível avisar a loja agora. Verifique sua conexão e tente novamente.',
      };
    }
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

  async fetchDeliveryFee(
    neighborhood: string,
    mode: DeliveryMode = 'entrega',
  ): Promise<number | null> {
    if (mode === 'retirada') return 0;
    try {
      const qs = new URLSearchParams({ neighborhood, mode });
      const res = await fetch(`${API_BASE}/shipping/fee?${qs}`);
      if (!res.ok) return null;
      const data = (await res.json()) as { fee?: number };
      return typeof data.fee === 'number' ? data.fee : null;
    } catch {
      return null;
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

  private updateLocalOrder(order: OrderSummary): void {
    const localOrders = this.loadLocalOrders();
    if (!localOrders.some((o) => o.id === order.id)) return;
    this.saveLocalOrders(localOrders.map((o) => (o.id === order.id ? order : o)));
  }
}
