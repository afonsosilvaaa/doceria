import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { BagDrawer } from './components/bag-drawer/bag-drawer';
import { MusicButton } from './components/music-button/music-button';
import { AuthService } from './services/auth.service';
import { CartService } from './services/cart.service';
import { CatMusicService } from './services/cat-music.service';

@Component({
  imports: [RouterOutlet, RouterLink, MusicButton, BagDrawer],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly music = inject(CatMusicService);
  protected readonly auth = inject(AuthService);
  protected readonly cart = inject(CartService);

  protected readonly menuOpen = signal(false);
  protected readonly currentYear = new Date().getFullYear();

  protected readonly firstName = computed(() => {
    const fullName = this.auth.currentUser()?.name.trim() ?? '';
    return fullName.split(/\s+/)[0] || fullName;
  });

  ngOnInit(): void {
    this.music.initAutoplay();
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected logout(): void {
    this.auth.logout();
    this.cart.clearPersonalCoupons();
    this.closeMenu();
  }
}
