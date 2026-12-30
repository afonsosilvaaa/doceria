import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  DeliveryFee,
  DeliveryFeeTable,
  OrderSummary,
} from '../../models/shop.models';
import { API_BASE, CartService, PAYMENT_METHOD_LABELS } from '../../services/cart.service';

const ADMIN_TOKEN_KEY = 'candy_cat_admin_token';

@Component({
  imports: [FormsModule],
  selector: 'app-admin',
  templateUrl: './admin.html',
  styleUrl: './admin.css',
})
export class Admin {
  protected readonly cart = inject(CartService);
  protected readonly paymentLabels = PAYMENT_METHOD_LABELS;

  protected readonly tokenInput = signal('');
  protected readonly token = signal('');
  protected readonly authenticated = signal(false);
  protected readonly orders = signal<OrderSummary[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly actionMessage = signal('');
  protected readonly confirmingId = signal<string | null>(null);

  protected readonly deliveryFees = signal<DeliveryFee[]>([]);
  protected readonly defaultFee = signal(5);
  protected readonly defaultFeeInput = signal('5,00');
  protected readonly newNeighborhood = signal('');
  protected readonly newFee = signal('');
  protected readonly editingFeeId = signal<number | null>(null);
  protected readonly editNeighborhood = signal('');
  protected readonly editFee = signal('');
  protected readonly loadingFees = signal(false);
  protected readonly savingFee = signal(false);
  protected readonly feeError = signal('');
  protected readonly feeMessage = signal('');

  protected readonly pendingPix = computed(() => {
    const rows = this.orders().filter(
      (order) =>
        order.payment?.method === 'pix' &&
        order.payment?.status !== 'pago' &&
        order.status !== 'confirmado',
    );
    return [...rows].sort((a, b) => {
      const rank = (order: OrderSummary) =>
        order.payment?.status === 'pagamento_informado' ? 0 : 1;
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));
    });
  });

  protected readonly otherOrders = computed(() => {
    const pendingIds = new Set(this.pendingPix().map((order) => order.id));
    return this.orders().filter((order) => !pendingIds.has(order.id));
  });

  constructor() {
    const saved = this.loadToken();
    if (saved) {
      this.token.set(saved);
      this.authenticated.set(true);
      void this.loadDashboard(saved);
    }
  }

  protected async login(): Promise<void> {
    const entered = this.tokenInput().trim();
    if (!entered) {
      this.error.set('Informe o token administrativo.');
      return;
    }
    this.error.set('');
    this.actionMessage.set('');
    this.feeError.set('');
    this.feeMessage.set('');
    const ok = await this.requestOrders(entered);
    if (!ok) return;
    this.token.set(entered);
    this.authenticated.set(true);
    this.saveToken(entered);
    this.tokenInput.set('');
    await this.requestDeliveryFees(entered);
  }

  protected async refreshDashboard(): Promise<void> {
    const token = this.token();
    if (!token) return;
    this.actionMessage.set('');
    this.feeMessage.set('');
    await this.loadDashboard(token);
  }

  protected async confirmPix(order: OrderSummary): Promise<void> {
    const token = this.token();
    if (!token || this.confirmingId()) return;
    this.confirmingId.set(order.id);
    this.error.set('');
    this.actionMessage.set('');

    try {
      const res = await fetch(`${API_BASE}/orders/${encodeURIComponent(order.id)}/confirm-pix`, {
        method: 'PATCH',
        headers: { 'x-admin-token': token },
      });
      const data = (await res.json().catch(() => ({}))) as OrderSummary & { message?: string };
      if (!res.ok) {
        this.error.set(data.message ?? 'Não foi possível confirmar o pagamento.');
        return;
      }
      const updated: OrderSummary = { ...data, syncedWithBackend: true };
      this.orders.update((rows) =>
        rows.map((row) => (row.id === updated.id ? updated : row)),
      );
      this.actionMessage.set(`Pagamento do pedido ${updated.id} confirmado com sucesso.`);
    } catch {
      this.error.set('Não foi possível conectar à API. Tente novamente.');
    } finally {
      this.confirmingId.set(null);
    }
  }

  protected async addDeliveryFee(): Promise<void> {
    const token = this.token();
    if (!token || this.savingFee()) return;
    this.feeError.set('');
    this.feeMessage.set('');

    const neighborhood = this.newNeighborhood().trim().replace(/\s+/g, ' ');
    if (neighborhood.length < 2) {
      this.feeError.set('Informe o nome do bairro (mínimo de 2 caracteres).');
      return;
    }
    const fee = this.parseFee(this.newFee());
    if (fee === null) {
      this.feeError.set('Informe uma taxa válida entre R$ 0,00 e R$ 999,99.');
      return;
    }

    this.savingFee.set(true);
    try {
      const res = await fetch(`${API_BASE}/shipping/fees`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ neighborhood, fee }),
      });
      const data = (await res.json().catch(() => ({}))) as DeliveryFeeTable & { message?: string };
      if (!res.ok || !Array.isArray(data.fees)) {
        this.feeError.set(data.message ?? 'Não foi possível adicionar o bairro.');
        return;
      }
      this.applyFeeTable(data);
      this.newNeighborhood.set('');
      this.newFee.set('');
      this.feeMessage.set(
        `Bairro "${neighborhood}" adicionado com taxa de ${this.cart.formatPrice(fee)}.`,
      );
    } catch {
      this.feeError.set('Não foi possível conectar à API. Tente novamente.');
    } finally {
      this.savingFee.set(false);
    }
  }

  protected startEditFee(fee: DeliveryFee): void {
    this.editingFeeId.set(fee.id);
    this.editNeighborhood.set(fee.neighborhood);
    this.editFee.set(this.formatFeeInput(fee.fee));
    this.feeError.set('');
    this.feeMessage.set('');
  }

  protected cancelEditFee(): void {
    this.editingFeeId.set(null);
    this.editNeighborhood.set('');
    this.editFee.set('');
  }

  protected async saveEditFee(id: number): Promise<void> {
    const token = this.token();
    if (!token || this.savingFee()) return;
    this.feeError.set('');
    this.feeMessage.set('');

    const neighborhood = this.editNeighborhood().trim().replace(/\s+/g, ' ');
    if (neighborhood.length < 2) {
      this.feeError.set('Informe o nome do bairro (mínimo de 2 caracteres).');
      return;
    }
    const fee = this.parseFee(this.editFee());
    if (fee === null) {
      this.feeError.set('Informe uma taxa válida entre R$ 0,00 e R$ 999,99.');
      return;
    }

    this.savingFee.set(true);
    try {
      const res = await fetch(`${API_BASE}/shipping/fees/${id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ neighborhood, fee }),
      });
      const data = (await res.json().catch(() => ({}))) as DeliveryFeeTable & { message?: string };
      if (!res.ok || !Array.isArray(data.fees)) {
        this.feeError.set(data.message ?? 'Não foi possível salvar o bairro.');
        return;
      }
      this.applyFeeTable(data);
      this.cancelEditFee();
      this.feeMessage.set(`Taxa de "${neighborhood}" atualizada para ${this.cart.formatPrice(fee)}.`);
    } catch {
      this.feeError.set('Não foi possível conectar à API. Tente novamente.');
    } finally {
      this.savingFee.set(false);
    }
  }

  protected async removeDeliveryFee(fee: DeliveryFee): Promise<void> {
    const token = this.token();
    if (!token || this.savingFee()) return;
    this.feeError.set('');
    this.feeMessage.set('');
    this.savingFee.set(true);

    try {
      const res = await fetch(`${API_BASE}/shipping/fees/${fee.id}`, {
        method: 'DELETE',
        headers: { 'x-admin-token': token },
      });
      const data = (await res.json().catch(() => ({}))) as DeliveryFeeTable & { message?: string };
      if (!res.ok || !Array.isArray(data.fees)) {
        this.feeError.set(data.message ?? 'Não foi possível remover o bairro.');
        return;
      }
      this.applyFeeTable(data);
      if (this.editingFeeId() === fee.id) this.cancelEditFee();
      this.feeMessage.set(`Bairro "${fee.neighborhood}" removido da tabela.`);
    } catch {
      this.feeError.set('Não foi possível conectar à API. Tente novamente.');
    } finally {
      this.savingFee.set(false);
    }
  }

  protected async saveDefaultFee(): Promise<void> {
    const token = this.token();
    if (!token || this.savingFee()) return;
    this.feeError.set('');
    this.feeMessage.set('');

    const fee = this.parseFee(this.defaultFeeInput());
    if (fee === null) {
      this.feeError.set('Informe uma taxa padrão válida entre R$ 0,00 e R$ 999,99.');
      return;
    }

    this.savingFee.set(true);
    try {
      const res = await fetch(`${API_BASE}/shipping/default-fee`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ fee }),
      });
      const data = (await res.json().catch(() => ({}))) as DeliveryFeeTable & { message?: string };
      if (!res.ok || !Array.isArray(data.fees)) {
        this.feeError.set(data.message ?? 'Não foi possível salvar a taxa padrão.');
        return;
      }
      this.applyFeeTable(data);
      this.feeMessage.set(
        `Taxa padrão atualizada para ${this.cart.formatPrice(data.defaultFee)}.`,
      );
    } catch {
      this.feeError.set('Não foi possível conectar à API. Tente novamente.');
    } finally {
      this.savingFee.set(false);
    }
  }

  protected logout(): void {
    this.clearToken();
    this.token.set('');
    this.authenticated.set(false);
    this.orders.set([]);
    this.deliveryFees.set([]);
    this.editingFeeId.set(null);
    this.error.set('');
    this.actionMessage.set('');
    this.feeError.set('');
    this.feeMessage.set('');
    this.tokenInput.set('');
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

  protected formatDelivery(order: OrderSummary): string {
    const delivery = order.delivery;
    if (!delivery) return '';
    if (delivery.mode === 'retirada') {
      return `Retirada na loja — ${delivery.street}`;
    }
    const complement = delivery.complement ? `, ${delivery.complement}` : '';
    const reference = delivery.reference ? ` (${delivery.reference})` : '';
    return `${delivery.street}, ${delivery.number}${complement} — ${delivery.neighborhood}, ${delivery.city} · CEP ${delivery.zipCode}${reference}`;
  }

  protected statusLabel(order: OrderSummary): string {
    if (order.payment?.status === 'pago' || order.status === 'confirmado') {
      return 'Confirmado · Pago';
    }
    if (order.payment?.status === 'pagamento_informado') {
      return 'Pagamento informado';
    }
    return 'Aguardando pagamento';
  }

  private async loadDashboard(token: string): Promise<void> {
    await Promise.all([this.requestOrders(token), this.requestDeliveryFees(token)]);
  }

  private async requestOrders(token: string): Promise<boolean> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await fetch(`${API_BASE}/orders/admin`, {
        headers: { 'x-admin-token': token },
      });
      const data = (await res.json().catch(() => ({}))) as OrderSummary[] | { message?: string };
      if (!res.ok || !Array.isArray(data)) {
        const message = !Array.isArray(data) ? data.message : undefined;
        this.error.set(message ?? 'Não foi possível carregar os pedidos.');
        return false;
      }
      this.orders.set(data.map((order) => ({ ...order, syncedWithBackend: true })));
      return true;
    } catch {
      this.error.set('Não foi possível conectar à API. Verifique sua conexão e tente novamente.');
      return false;
    } finally {
      this.loading.set(false);
    }
  }

  private async requestDeliveryFees(token: string): Promise<boolean> {
    this.loadingFees.set(true);
    this.feeError.set('');
    try {
      const res = await fetch(`${API_BASE}/shipping/fees`, {
        headers: { 'x-admin-token': token },
      });
      const data = (await res.json().catch(() => ({}))) as DeliveryFeeTable & { message?: string };
      if (!res.ok || !Array.isArray(data.fees)) {
        this.feeError.set(data.message ?? 'Não foi possível carregar a tabela de taxas.');
        return false;
      }
      this.applyFeeTable(data);
      return true;
    } catch {
      this.feeError.set('Não foi possível conectar à API. Verifique sua conexão e tente novamente.');
      return false;
    } finally {
      this.loadingFees.set(false);
    }
  }

  private applyFeeTable(table: DeliveryFeeTable): void {
    const defaultFee = Number(table.defaultFee);
    this.defaultFee.set(Number.isFinite(defaultFee) ? defaultFee : 0);
    this.defaultFeeInput.set(this.formatFeeInput(Number.isFinite(defaultFee) ? defaultFee : 0));
    this.deliveryFees.set(Array.isArray(table.fees) ? table.fees : []);
  }

  private parseFee(raw: string | number): number | null {
    const normalized = String(raw ?? '').trim().replace(',', '.');
    if (!normalized) return null;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 999.99) return null;
    return Number(parsed.toFixed(2));
  }

  private formatFeeInput(value: number): string {
    return Number(value).toFixed(2).replace('.', ',');
  }

  private loadToken(): string {
    try {
      return sessionStorage.getItem(ADMIN_TOKEN_KEY) ?? '';
    } catch {
      return '';
    }
  }

  private saveToken(token: string): void {
    try {
      sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
    } catch {
      // Ignora ambientes sem sessionStorage
    }
  }

  private clearToken(): void {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    } catch {
      // Ignora ambientes sem sessionStorage
    }
  }
}
