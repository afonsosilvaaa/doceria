import { Component, inject, signal } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Coupon, OrderSummary } from '../../models/shop.models';
import { AuthService } from '../../services/auth.service';
import { CartService, PAYMENT_METHOD_LABELS } from '../../services/cart.service';

@Component({
  imports: [RouterLink],
  selector: 'app-orders',
  templateUrl: './orders.html',
  styleUrl: './orders.css',
})
export class Orders {
  protected readonly auth = inject(AuthService);
  protected readonly cart = inject(CartService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly paymentLabels = PAYMENT_METHOD_LABELS;
  protected readonly orders = signal<OrderSummary[]>([]);
  protected readonly loading = signal(true);
  protected readonly expandedPixId = signal<string | null>(null);
  protected readonly copiedKey = signal<string | null>(null);
  protected readonly confirmingId = signal<string | null>(null);

  constructor() {
    void this.loadData();
  }

  protected async loadData(): Promise<void> {
    this.loading.set(true);
    try {
      await this.cart.refreshPersonalCoupons();
      const rows = await this.cart.fetchMyOrders();
      this.orders.set(rows);
    } finally {
      this.loading.set(false);
    }
  }

  protected togglePix(orderId: string): void {
    this.expandedPixId.update((cur) => (cur === orderId ? null : orderId));
  }

  protected safeQr(order: OrderSummary): SafeHtml | null {
    const svg = order.pix?.qrSvg;
    return svg ? this.sanitizer.bypassSecurityTrustHtml(svg) : null;
  }

  protected async copyText(value: string, key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      this.copiedKey.set(key);
      setTimeout(() => {
        if (this.copiedKey() === key) this.copiedKey.set(null);
      }, 2200);
    } catch {
      this.copiedKey.set(null);
    }
  }

  protected async confirmPix(orderId: string): Promise<void> {
    this.confirmingId.set(orderId);
    try {
      const updated = await this.cart.confirmPixPayment(orderId);
      if (updated) {
        this.orders.update((list) => list.map((o) => (o.id === orderId ? updated : o)));
      }
    } finally {
      this.confirmingId.set(null);
    }
  }

  protected formatDate(iso?: string): string {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  }

  protected statusLabel(order: OrderSummary): string {
    if (order.payment?.status === 'pago' || order.status === 'confirmado') {
      return 'Confirmado · Pago';
    }
    if (order.payment?.status === 'aguardando_pix') {
      return 'Aguardando Pix';
    }
    return 'Recebido';
  }

  protected isCouponUsed(coupon: Coupon): boolean {
    return Boolean(coupon.usedAt);
  }
}
