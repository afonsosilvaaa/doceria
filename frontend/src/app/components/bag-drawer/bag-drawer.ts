import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CartService } from '../../services/cart.service';

@Component({
  imports: [FormsModule, RouterLink],
  selector: 'app-bag-drawer',
  templateUrl: './bag-drawer.html',
  styleUrl: './bag-drawer.css',
})
export class BagDrawer {
  protected readonly cart = inject(CartService);
  private readonly router = inject(Router);
  protected readonly couponInput = signal('');

  protected async applyCoupon(): Promise<void> {
    const ok = await this.cart.applyCoupon(this.couponInput());
    if (ok) {
      this.couponInput.set('');
    }
  }

  protected async quickApply(code: string): Promise<void> {
    this.couponInput.set(code);
    await this.applyCoupon();
  }

  protected goToCheckout(): void {
    this.cart.closeDrawer();
    void this.router.navigateByUrl('/finalizar-pedido');
  }
}
