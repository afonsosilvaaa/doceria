import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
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
});
