import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CartService } from '../../services/cart.service';

@Component({
  imports: [FormsModule, RouterLink],
  selector: 'app-bag-drawer',
  templateUrl: './bag-drawer.html',
  styleUrl: './bag-drawer.css',
})
export class BagDrawer {
  protected readonly cart = inject(CartService);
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
}
