import { Injectable, computed, signal } from '@angular/core';
import { CartItem, Coupon, OrderSummary, Product } from '../models/shop.models';

const API_BASE = 'http://localhost:3000/api';
const BAG_STORAGE_KEY = 'candy_cat_bag';
const DONATION_RATE = 0.15;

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
  readonly products = signal<Product[]>(DEFAULT_PRODUCTS);
  readonly availableCoupons = signal<Coupon[]>(DEFAULT_COUPONS);
  readonly items = signal<CartItem[]>(this.loadBag());
  readonly drawerOpen = signal(false);

  readonly appliedCoupon = signal<Coupon | null>(null);
  readonly couponError = signal('');
  readonly lastOrder = signal<OrderSummary | null>(null);
  readonly checkingOut = signal(false);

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

  async applyCoupon(rawCode: string): Promise<boolean> {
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

    try {
      const res = await fetch(`${API_BASE}/coupons/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotal }),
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

  removeCoupon(): void {
    this.appliedCoupon.set(null);
    this.couponError.set('');
  }

  async checkout(): Promise<void> {
    if (this.items().length === 0 || this.checkingOut()) return;

    this.checkingOut.set(true);
    const payload = {
      items: this.items().map((i) => ({ productId: i.product.id, quantity: i.quantity })),
      couponCode: this.appliedCoupon()?.code ?? null,
    };

    try {
      const res = await fetch(`${API_BASE}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const order = (await res.json()) as {
          id: string;
          total: number;
          discount: number;
          donatedAmount: number;
          couponCode: string | null;
        };
        this.lastOrder.set({ ...order, syncedWithBackend: true });
        this.clearBag();
        return;
      }
    } catch {
      // Sem backend conectado: confirma o pedido localmente como demonstração.
    } finally {
      this.checkingOut.set(false);
    }

    this.lastOrder.set({
      id: `CC-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      total: this.total(),
      discount: this.discount(),
      donatedAmount: this.donatedAmount(),
      couponCode: this.appliedCoupon()?.code ?? null,
      syncedWithBackend: false,
    });
    this.clearBag();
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
    const coupon = this.availableCoupons().find((c) => c.code === code);
    if (!coupon) {
      this.couponError.set('Cupom não encontrado ou expirado.');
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
}
