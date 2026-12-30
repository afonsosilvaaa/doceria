import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import {
  DeliveryMode,
  OrderSummary,
  PaymentMethod,
  SavedAddress,
} from '../../models/shop.models';
import { AuthService } from '../../services/auth.service';
import {
  CartService,
  PAYMENT_METHOD_LABELS,
  STORE_ADDRESS,
  STORE_WHATSAPP_NUMBER,
} from '../../services/cart.service';

type CheckoutStep = 'details' | 'payment' | 'confirmation';

interface PaymentOption {
  id: PaymentMethod;
  title: string;
  description: string;
}

const SAVED_ADDRESSES_KEY = 'candy_cat_saved_addresses';
const LAST_PHONE_KEY = 'candy_cat_last_phone';

@Component({
  imports: [FormsModule, RouterLink],
  selector: 'app-checkout',
  templateUrl: './checkout.html',
  styleUrl: './checkout.css',
})
export class Checkout {
  protected readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly storeAddress = STORE_ADDRESS;
  protected readonly paymentLabels = PAYMENT_METHOD_LABELS;

  protected readonly paymentOptions: PaymentOption[] = [
    {
      id: 'pix',
      title: 'Pix direto',
      description: 'Use a chave Pix e o QR Code gerados na confirmação. A loja confirma o pagamento.',
    },
    {
      id: 'mercadopago',
      title: 'Cartão ou Pix automático',
      description: 'Pague com cartão de crédito/débito ou Pix pelo Mercado Pago Checkout Pro.',
    },
    {
      id: 'dinheiro',
      title: 'Dinheiro',
      description: 'Pagamento em espécie na entrega ou retirada. Informe se precisar de troco.',
    },
  ];

  protected readonly step = signal<CheckoutStep>('details');
  protected readonly error = signal('');
  protected readonly pixCopied = signal(false);
  protected readonly pixCodeCopied = signal(false);
  protected readonly rewardCopied = signal(false);
  protected readonly notifyingPix = signal(false);
  protected readonly pixNotifyError = signal('');
  protected readonly couponInput = signal('');
  protected readonly deliveryFee = signal(0);
  private feeRequestId = 0;

  protected readonly orderTotal = computed(() =>
    Number((this.cart.total() + this.deliveryFee()).toFixed(2)),
  );

  // Customer info
  protected readonly name = signal(this.auth.currentUser()?.name ?? '');
  protected readonly email = signal(this.auth.currentUser()?.email ?? '');
  protected readonly phone = signal(this.loadLastPhone());

  // Delivery / address
  protected readonly deliveryMode = signal<DeliveryMode>('entrega');
  protected readonly savedAddresses = signal<SavedAddress[]>(this.loadSavedAddresses());
  protected readonly selectedAddressId = signal<string>(
    this.savedAddresses()[0]?.id ?? 'new',
  );

  protected readonly zipCode = signal('');
  protected readonly street = signal('');
  protected readonly number = signal('');
  protected readonly complement = signal('');
  protected readonly neighborhood = signal('');
  protected readonly city = signal('');
  protected readonly reference = signal('');

  // Payment
  protected readonly paymentMethod = signal<PaymentMethod>('pix');
  protected readonly changeFor = signal('');

  protected readonly confirmedOrder = signal<OrderSummary | null>(null);

  protected readonly pixQrSafeHtml = computed<SafeHtml | null>(() => {
    const svg = this.confirmedOrder()?.pix?.qrSvg;
    return svg ? this.sanitizer.bypassSecurityTrustHtml(svg) : null;
  });

  protected readonly selectedSavedAddress = computed(() =>
    this.savedAddresses().find((a) => a.id === this.selectedAddressId()) ?? null,
  );

  protected readonly showingAddressForm = computed(
    () =>
      this.deliveryMode() === 'entrega' &&
      (this.savedAddresses().length === 0 || this.selectedAddressId() === 'new'),
  );

  protected readonly addressPreview = computed(() => {
    if (this.deliveryMode() === 'retirada') {
      return `Retirada na loja — ${this.storeAddress}`;
    }
    const addr = this.getActiveAddressData();
    if (!addr.street) return '';
    const comp = addr.complement ? `, ${addr.complement}` : '';
    const ref = addr.reference ? ` (${addr.reference})` : '';
    return `${addr.street}, ${addr.number}${comp} — ${addr.neighborhood}, ${addr.city} · CEP ${addr.zipCode}${ref}`;
  });

  protected readonly whatsappUrl = computed(() => {
    const order = this.confirmedOrder();
    const lines: string[] = [];

    if (order) {
      lines.push(`Olá, Candy Cat! Acabei de fazer o pedido *${order.id}*.`);
    } else {
      lines.push('Olá, Candy Cat! Gostaria de falar sobre o meu pedido:');
    }

    lines.push('');
    const items = order?.items ?? this.cart.items().map((i) => ({
      title: i.product.title,
      quantity: i.quantity,
      lineTotal: i.product.price * i.quantity,
    }));

    if (items.length > 0) {
      lines.push('*Itens:*');
      for (const item of items) {
        lines.push(`• ${item.quantity}x ${item.title} (${this.cart.formatPrice(item.lineTotal)})`);
      }
    }

    const total = order?.total ?? this.orderTotal();
    const coupon = order?.couponCode ?? this.cart.appliedCoupon()?.code;
    if (coupon) {
      lines.push(`Cupom: ${coupon}`);
    }
    lines.push(`*Total:* ${this.cart.formatPrice(total)}`);

    const customerName = order?.customer?.name ?? this.name().trim();
    const customerPhone = order?.customer?.phone ?? this.phone().trim();
    if (customerName) {
      lines.push(`*Nome:* ${customerName}`);
    }
    if (customerPhone) {
      lines.push(`*Telefone:* ${customerPhone}`);
    }

    const deliverySummary = order?.delivery
      ? this.formatOrderDelivery(order)
      : this.addressPreview();
    if (deliverySummary) {
      lines.push(`*Entrega:* ${deliverySummary}`);
    }

    const method = order?.payment?.method ?? this.paymentMethod();
    lines.push(`*Pagamento:* ${this.paymentLabels[method]}`);
    const change = order?.payment?.changeFor ?? this.parseChangeFor();
    if (method === 'dinheiro' && change !== null) {
      lines.push(`Troco para: ${this.cart.formatPrice(change)}`);
    }

    return `https://wa.me/${STORE_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
  });

  constructor() {
    const existing = this.savedAddresses()[0];
    if (existing) {
      this.applySavedAddress(existing);
    }
    void this.loadRemoteAddresses();
    void this.cart.refreshPersonalCoupons(this.email() || undefined);
  }

  private async loadRemoteAddresses(): Promise<void> {
    const remote = await this.cart.fetchSavedAddressesFromApi();
    if (remote && remote.length > 0) {
      this.savedAddresses.set(remote);
      this.selectedAddressId.set(remote[0].id);
      this.applySavedAddress(remote[0]);
    }
  }

  protected onPhoneChange(raw: string): void {
    const digits = raw.replace(/\D/g, '').slice(0, 11);
    let formatted = digits;
    if (digits.length > 2) {
      formatted = `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    }
    if (digits.length > 7) {
      formatted = `(${digits.slice(0, 2)}) ${digits.slice(2, digits.length === 11 ? 7 : 6)}-${digits.slice(digits.length === 11 ? 7 : 6)}`;
    }
    this.phone.set(formatted);
  }

  protected onZipChange(raw: string): void {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    const formatted = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
    this.zipCode.set(formatted);
  }

  protected selectDeliveryMode(mode: DeliveryMode): void {
    this.deliveryMode.set(mode);
    this.error.set('');
    void this.refreshDeliveryFee();
  }

  protected onNeighborhoodChange(raw: string): void {
    this.neighborhood.set(raw);
    void this.refreshDeliveryFee();
  }

  protected selectSavedAddress(addressId: string): void {
    this.selectedAddressId.set(addressId);
    this.error.set('');
    if (addressId === 'new') {
      this.zipCode.set('');
      this.street.set('');
      this.number.set('');
      this.complement.set('');
      this.neighborhood.set('');
      this.city.set('');
      this.reference.set('');
      void this.refreshDeliveryFee();
      return;
    }
    const found = this.savedAddresses().find((a) => a.id === addressId);
    if (found) {
      this.applySavedAddress(found);
    }
  }

  protected removeSavedAddress(addressId: string, event: Event): void {
    event.stopPropagation();
    const updated = this.savedAddresses().filter((a) => a.id !== addressId);
    this.savedAddresses.set(updated);
    this.persistSavedAddresses(updated);
    void this.cart.deleteSavedAddressFromApi(addressId);
    if (this.selectedAddressId() === addressId) {
      const next = updated[0];
      if (next) {
        this.selectSavedAddress(next.id);
      } else {
        this.selectSavedAddress('new');
      }
    }
  }

  protected goToPayment(): void {
    this.error.set('');
    const validationError = this.validateDetails();
    if (validationError) {
      this.error.set(validationError);
      return;
    }

    this.saveLastPhone(this.phone().trim());
    if (this.deliveryMode() === 'entrega' && this.selectedAddressId() === 'new') {
      this.saveCurrentAddressIfNew();
    }

    void this.cart.refreshPersonalCoupons(this.email().trim().toLowerCase());
    this.step.set('payment');
    this.scrollTop();
  }

  protected async applyCouponInCheckout(): Promise<void> {
    const ok = await this.cart.applyCoupon(this.couponInput(), this.email().trim().toLowerCase());
    if (ok) {
      this.couponInput.set('');
    }
  }

  protected async quickApplyCoupon(code: string): Promise<void> {
    this.couponInput.set(code);
    await this.applyCouponInCheckout();
  }

  protected backToDetails(): void {
    this.error.set('');
    this.step.set('details');
    this.scrollTop();
  }

  protected async confirmOrder(): Promise<void> {
    this.error.set('');
    const detailsError = this.validateDetails();
    if (detailsError) {
      this.error.set(detailsError);
      this.step.set('details');
      return;
    }

    const changeValue = this.parseChangeFor();
    if (this.paymentMethod() === 'dinheiro' && this.changeFor().trim()) {
      if (changeValue === null || changeValue < this.orderTotal()) {
        this.error.set(
          `Informe um valor de troco igual ou maior que ${this.cart.formatPrice(this.orderTotal())}.`,
        );
        return;
      }
    }

    const address = this.getActiveAddressData();
    const result = await this.cart.checkout({
      customer: {
        name: this.name().trim(),
        email: this.email().trim().toLowerCase(),
        phone: this.phone().trim(),
      },
      delivery: {
        mode: this.deliveryMode(),
        street: this.deliveryMode() === 'retirada' ? this.storeAddress : address.street,
        number: this.deliveryMode() === 'retirada' ? '' : address.number,
        complement: this.deliveryMode() === 'retirada' ? '' : address.complement,
        neighborhood: this.deliveryMode() === 'retirada' ? 'Centro' : address.neighborhood,
        city: this.deliveryMode() === 'retirada' ? '' : address.city,
        zipCode: this.deliveryMode() === 'retirada' ? '' : address.zipCode,
        reference: address.reference,
      },
      payment: {
        method: this.paymentMethod(),
        changeFor: this.paymentMethod() === 'dinheiro' ? changeValue : null,
      },
    });

    if (!result.ok || !result.order) {
      this.error.set(result.message ?? 'Não foi possível confirmar o pedido.');
      return;
    }

    this.confirmedOrder.set(result.order);
    if (result.order.payment?.checkoutUrl) {
      window.location.assign(result.order.payment.checkoutUrl);
      return;
    }
    this.step.set('confirmation');
    this.scrollTop();
  }

  protected async copyPixKey(): Promise<void> {
    const key = this.confirmedOrder()?.pix?.key;
    if (key) {
      await this.copyText(key, this.pixCopied);
    }
  }

  protected async copyPixCode(): Promise<void> {
    const code = this.confirmedOrder()?.pix?.code;
    if (code) {
      await this.copyText(code, this.pixCodeCopied);
    }
  }

  protected async copyRewardCoupon(): Promise<void> {
    const code = this.confirmedOrder()?.rewardCoupon?.code;
    if (code) {
      await this.copyText(code, this.rewardCopied);
    }
  }

  protected async notifyPixPayment(): Promise<void> {
    const order = this.confirmedOrder();
    if (!order || this.notifyingPix()) return;
    this.notifyingPix.set(true);
    this.pixNotifyError.set('');
    const result = await this.cart.notifyPixPayment(order);
    this.notifyingPix.set(false);
    if (!result.ok || !result.order) {
      this.pixNotifyError.set(result.message ?? 'Não foi possível avisar a loja agora.');
      return;
    }
    this.confirmedOrder.set(result.order);
  }

  private async copyText(value: string, flag: { set(v: boolean): void }): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      flag.set(true);
      setTimeout(() => flag.set(false), 2500);
    } catch {
      flag.set(false);
    }
  }

  protected finishAndGoHome(): void {
    this.cart.dismissOrderSummary();
    void this.router.navigateByUrl('/');
  }

  protected formatOrderDelivery(order: OrderSummary): string {
    const d = order.delivery;
    if (!d) return '';
    if (d.mode === 'retirada') {
      return `Retirada na loja — ${this.storeAddress}`;
    }
    const comp = d.complement ? `, ${d.complement}` : '';
    const ref = d.reference ? ` (${d.reference})` : '';
    return `${d.street}, ${d.number}${comp} — ${d.neighborhood}, ${d.city} · CEP ${d.zipCode}${ref}`;
  }

  private validateDetails(): string | null {
    if (this.name().trim().length < 2) {
      return 'Informe seu nome completo (mínimo de 2 caracteres).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email().trim().toLowerCase())) {
      return 'Informe um e-mail válido.';
    }
    const phoneDigits = this.phone().replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      return 'Informe um telefone válido com DDD.';
    }

    if (this.deliveryMode() === 'entrega') {
      const addr = this.getActiveAddressData();
      if (addr.zipCode.replace(/\D/g, '').length !== 8) {
        return 'Informe um CEP válido com 8 dígitos.';
      }
      if (addr.street.length < 3) {
        return 'Informe a rua ou avenida para entrega.';
      }
      if (!addr.number) {
        return 'Informe o número do endereço.';
      }
      if (addr.neighborhood.length < 2) {
        return 'Informe o bairro para entrega.';
      }
      if (addr.city.length < 2) {
        return 'Informe a cidade para entrega.';
      }
    }

    return null;
  }

  private getActiveAddressData() {
    const saved = this.selectedSavedAddress();
    if (saved && this.selectedAddressId() !== 'new') {
      return {
        zipCode: saved.zipCode,
        street: saved.street,
        number: saved.number,
        complement: saved.complement,
        neighborhood: saved.neighborhood,
        city: saved.city,
        reference: saved.reference,
      };
    }
    return {
      zipCode: this.zipCode().trim(),
      street: this.street().trim(),
      number: this.number().trim(),
      complement: this.complement().trim(),
      neighborhood: this.neighborhood().trim(),
      city: this.city().trim(),
      reference: this.reference().trim(),
    };
  }

  private parseChangeFor(): number | null {
    const raw = this.changeFor().trim().replace(/\./g, '').replace(',', '.');
    if (!raw) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return null;
    return Number(parsed.toFixed(2));
  }

  private applySavedAddress(address: SavedAddress): void {
    this.zipCode.set(address.zipCode);
    this.street.set(address.street);
    this.number.set(address.number);
    this.complement.set(address.complement);
    this.neighborhood.set(address.neighborhood);
    this.city.set(address.city);
    this.reference.set(address.reference);
    void this.refreshDeliveryFee();
  }

  private async refreshDeliveryFee(): Promise<void> {
    const requestId = ++this.feeRequestId;
    const mode = this.deliveryMode();
    if (mode === 'retirada') {
      this.deliveryFee.set(0);
      return;
    }
    const neighborhood = this.getActiveAddressData().neighborhood.trim();
    if (!neighborhood) {
      this.deliveryFee.set(0);
      return;
    }
    const fee = await this.cart.fetchDeliveryFee(neighborhood, mode);
    if (requestId === this.feeRequestId) {
      this.deliveryFee.set(fee ?? 0);
    }
  }

  private saveCurrentAddressIfNew(): void {
    const data = this.getActiveAddressData();
    if (!data.street || !data.number) return;

    const existing = this.savedAddresses().find(
      (a) =>
        a.zipCode === data.zipCode &&
        a.street.toLowerCase() === data.street.toLowerCase() &&
        a.number === data.number,
    );
    if (existing) {
      this.selectedAddressId.set(existing.id);
      return;
    }

    const created: SavedAddress = {
      id: `addr-${Date.now()}`,
      label: `${data.street}, ${data.number}`,
      ...data,
    };
    const updated = [created, ...this.savedAddresses()].slice(0, 4);
    this.savedAddresses.set(updated);
    this.selectedAddressId.set(created.id);
    this.persistSavedAddresses(updated);
  }

  private loadSavedAddresses(): SavedAddress[] {
    try {
      const raw = localStorage.getItem(SAVED_ADDRESSES_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as SavedAddress[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private persistSavedAddresses(addresses: SavedAddress[]): void {
    try {
      localStorage.setItem(SAVED_ADDRESSES_KEY, JSON.stringify(addresses));
    } catch {
      // Ignora ambientes sem localStorage
    }
  }

  private loadLastPhone(): string {
    try {
      return localStorage.getItem(LAST_PHONE_KEY) ?? '';
    } catch {
      return '';
    }
  }

  private saveLastPhone(phone: string): void {
    try {
      localStorage.setItem(LAST_PHONE_KEY, phone);
    } catch {
      // Ignora ambientes sem localStorage
    }
  }

  private scrollTop(): void {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // Ambiente de teste sem scrollTo
    }
  }
}
