import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { Checkout } from './pages/checkout/checkout';
import { AuthService } from './services/auth.service';
import { CartService } from './services/cart.service';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should render brand, bag button and music button', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.brand')?.textContent).toContain('Candy Cat');
    expect(compiled.querySelector('.bag-trigger')).toBeTruthy();
    expect(compiled.querySelector('.music-disc')).toBeTruthy();
  });

  it('should add products to bag and apply coupon discount', async () => {
    const cart = TestBed.inject(CartService);
    const cake = cart.products()[0];
    cart.addItem(cake);
    expect(cart.itemCount()).toBe(1);
    expect(cart.subtotal()).toBe(115);

    const applied = await cart.applyCoupon('MIAU10');
    expect(applied).toBe(true);
    expect(cart.discount()).toBe(11.5);
    expect(cart.total()).toBe(103.5);
    expect(cart.donatedAmount()).toBe(15.52);
  });

  it('should register and authenticate a user locally when API is offline', async () => {
    const auth = TestBed.inject(AuthService);
    const registerResult = await auth.register('Maria Silva', 'maria@candycat.com', '123456');
    expect(registerResult.ok).toBe(true);
    expect(auth.currentUser()?.name).toBe('Maria Silva');

    auth.logout();
    expect(auth.currentUser()).toBeNull();

    const wrongLogin = await auth.login('maria@candycat.com', 'errada');
    expect(wrongLogin.ok).toBe(false);

    const okLogin = await auth.login('maria@candycat.com', '123456');
    expect(okLogin.ok).toBe(true);
    expect(auth.currentUser()?.email).toBe('maria@candycat.com');
  });

  it('should require customer details and address before showing payment step', async () => {
    const cart = TestBed.inject(CartService);
    cart.addItem(cart.products()[0]);

    const fixture = TestBed.createComponent(Checkout);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const nextBtn = el.querySelector('form button[type="submit"]') as HTMLButtonElement;
    nextBtn.click();
    fixture.detectChanges();

    expect(el.querySelector('.checkout-error')?.textContent).toContain('nome completo');
    expect(el.textContent).not.toContain('Escolha como deseja pagar');
  });

  it('should complete checkout with delivery info, payment methods, and WhatsApp link', async () => {
    const cart = TestBed.inject(CartService);
    cart.addItem(cart.products()[0]);

    const fixture = TestBed.createComponent(Checkout);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const setInput = (selector: string, value: string) => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    setInput('input[name="name"]', 'Ana Souza');
    setInput('input[name="email"]', 'ana@candycat.com');
    setInput('input[name="phone"]', '11988887777');
    setInput('input[name="zipCode"]', '01001000');
    setInput('input[name="city"]', 'São Paulo');
    setInput('input[name="street"]', 'Rua das Flores');
    setInput('input[name="number"]', '123');
    setInput('input[name="neighborhood"]', 'Centro');

    (el.querySelector('form button[type="submit"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Escolha como deseja pagar');
    expect(el.textContent).toContain('Pix');
    expect(el.textContent).toContain('Cartão de crédito');
    expect(el.textContent).toContain('Cartão de débito');
    expect(el.textContent).toContain('Dinheiro');

    const waLink = el.querySelector('.whatsapp-card a.btn-whatsapp') as HTMLAnchorElement;
    expect(waLink?.href).toContain('https://wa.me/');
    expect(decodeURIComponent(waLink?.href)).toContain('Ana Souza');

    const confirmBtn = Array.from(el.querySelectorAll('.step-actions button')).find((b) =>
      b.textContent?.includes('Confirmar pedido'),
    ) as HTMLButtonElement;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    confirmBtn.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    fixture.detectChanges();
    fetchSpy.mockRestore();

    expect(el.textContent).toContain('Obrigada pelo seu pedido!');
    expect(cart.itemCount()).toBe(0);
    expect(cart.lastOrder()?.customer?.name).toBe('Ana Souza');
    expect(cart.lastOrder()?.payment?.method).toBe('pix');
    expect(cart.lastOrder()?.pix?.code).toContain('br.gov.bcb.pix');
    expect(cart.lastOrder()?.rewardCoupon?.code).toMatch(/^VOLTE20-/);
    expect(cart.lastOrder()?.rewardCoupon?.value).toBe(20);
    expect(el.textContent).toContain('Recompensa 1ª compra');
  });

  it('should apply the 20% first-purchase reward coupon on second order and mark it used', async () => {
    const cart = TestBed.inject(CartService);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    try {
      cart.addItem(cart.products()[0]); // R$ 115
      const first = await cart.checkout({
        customer: { name: 'Lucas Lima', email: 'lucas@candycat.com', phone: '(11) 99999-1111' },
        delivery: {
          mode: 'retirada',
          street: 'Rua dos Bigodes, 248 — Centro',
          number: '',
          complement: '',
          neighborhood: 'Centro',
          city: '',
          zipCode: '',
          reference: '',
        },
        payment: { method: 'pix', changeFor: null },
      });
      expect(first.ok).toBe(true);
      const rewardCode = first.order?.rewardCoupon?.code;
      expect(rewardCode).toMatch(/^VOLTE20-/);

      // Second purchase using the 20% reward coupon
      cart.addItem(cart.products()[0]); // R$ 115
      const applied = await cart.applyCoupon(rewardCode!, 'lucas@candycat.com');
      expect(applied).toBe(true);
      expect(cart.discount()).toBe(23);
      expect(cart.total()).toBe(92);

      const second = await cart.checkout({
        customer: { name: 'Lucas Lima', email: 'lucas@candycat.com', phone: '(11) 99999-1111' },
        delivery: {
          mode: 'retirada',
          street: 'Rua dos Bigodes, 248 — Centro',
          number: '',
          complement: '',
          neighborhood: 'Centro',
          city: '',
          zipCode: '',
          reference: '',
        },
        payment: { method: 'credito', changeFor: null },
      });
      expect(second.ok).toBe(true);
      expect(second.order?.total).toBe(92);
      expect(second.order?.rewardCoupon).toBeNull();

      // Cannot reuse single-use reward coupon
      cart.addItem(cart.products()[0]);
      const reused = await cart.applyCoupon(rewardCode!, 'lucas@candycat.com');
      expect(reused).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
