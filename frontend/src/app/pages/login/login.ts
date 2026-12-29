import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CartService } from '../../services/cart.service';

@Component({
  imports: [FormsModule, RouterLink],
  selector: 'app-login',
  templateUrl: './login.html',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly cart = inject(CartService);
  private readonly router = inject(Router);

  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly error = signal('');
  protected readonly loading = signal(false);

  protected async onSubmit(): Promise<void> {
    this.error.set('');
    this.loading.set(true);
    try {
      const result = await this.auth.login(this.email(), this.password());
      if (!result.ok) {
        this.error.set(result.message ?? 'Não foi possível entrar.');
        return;
      }
      void this.cart.refreshPersonalCoupons();
      void this.router.navigateByUrl('/');
    } finally {
      this.loading.set(false);
    }
  }
}
