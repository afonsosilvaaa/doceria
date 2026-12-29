import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { CartService } from '../../services/cart.service';

@Component({
  imports: [FormsModule, RouterLink],
  selector: 'app-register',
  templateUrl: './register.html',
})
export class Register {
  private readonly auth = inject(AuthService);
  private readonly cart = inject(CartService);
  private readonly router = inject(Router);

  protected readonly name = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly confirmPassword = signal('');
  protected readonly error = signal('');
  protected readonly loading = signal(false);

  protected async onSubmit(): Promise<void> {
    this.error.set('');
    if (this.password() !== this.confirmPassword()) {
      this.error.set('As senhas não coincidem.');
      return;
    }

    this.loading.set(true);
    try {
      const result = await this.auth.register(this.name(), this.email(), this.password());
      if (!result.ok) {
        this.error.set(result.message ?? 'Não foi possível criar a conta.');
        return;
      }
      void this.cart.refreshPersonalCoupons();
      void this.router.navigateByUrl('/');
    } finally {
      this.loading.set(false);
    }
  }
}
