import { Injectable, signal } from '@angular/core';

export interface UserProfile {
  id?: string;
  name: string;
  email: string;
  phone?: string;
}

interface StoredUser extends UserProfile {
  passwordHash: string;
}

const API_BASE = 'https://doceria-al2r.onrender.com/api';
const USERS_KEY = 'candy_cat_users';
const SESSION_KEY = 'candy_cat_session';
const TOKEN_KEY = 'candy_cat_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly currentUser = signal<UserProfile | null>(this.loadSession());

  async register(
    name: string,
    email: string,
    password: string,
  ): Promise<{ ok: boolean; message?: string }> {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      return { ok: false, message: 'Informe seu nome (mínimo de 2 caracteres).' };
    }
    if (!this.isValidEmail(cleanEmail)) {
      return { ok: false, message: 'Informe um e-mail válido.' };
    }
    if (password.length < 6) {
      return { ok: false, message: 'A senha deve ter pelo menos 6 caracteres.' };
    }

    try {
      const res = await fetch(`${API_BASE}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName, email: cleanEmail, password }),
      });
      const data = (await res.json()) as { user?: UserProfile; token?: string; message?: string };
      if (!res.ok || !data.user) {
        return { ok: false, message: data.message ?? 'Não foi possível criar a conta.' };
      }
      this.setSession(data.user, data.token);
      return { ok: true };
    } catch {
      return this.registerLocally(cleanName, cleanEmail, password);
    }
  }

  async login(email: string, password: string): Promise<{ ok: boolean; message?: string }> {
    const cleanEmail = email.trim().toLowerCase();

    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = (await res.json()) as { user?: UserProfile; token?: string; message?: string };
      if (!res.ok || !data.user) {
        return { ok: false, message: data.message ?? 'E-mail ou senha incorretos.' };
      }
      this.setSession(data.user, data.token);
      return { ok: true };
    } catch {
      return this.loginLocally(cleanEmail, password);
    }
  }

  getToken(): string | null {
    return this.safeGet(TOKEN_KEY);
  }

  getAuthHeaders(): Record<string, string> {
    const token = this.getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  logout(): void {
    this.currentUser.set(null);
    this.safeRemove(SESSION_KEY);
    this.safeRemove(TOKEN_KEY);
  }

  private registerLocally(
    cleanName: string,
    cleanEmail: string,
    password: string,
  ): { ok: boolean; message?: string } {
    const users = this.loadUsers();
    if (users.some((u) => u.email === cleanEmail)) {
      return { ok: false, message: 'Já existe uma conta cadastrada com este e-mail.' };
    }

    const newUser: StoredUser = {
      name: cleanName,
      email: cleanEmail,
      passwordHash: this.hashSimple(password),
    };
    users.push(newUser);
    this.saveUsers(users);
    this.setSession({ name: cleanName, email: cleanEmail });
    return { ok: true };
  }

  private loginLocally(cleanEmail: string, password: string): { ok: boolean; message?: string } {
    const users = this.loadUsers();
    const user = users.find(
      (u) => u.email === cleanEmail && u.passwordHash === this.hashSimple(password),
    );
    if (!user) {
      return { ok: false, message: 'E-mail ou senha incorretos.' };
    }
    this.setSession({ name: user.name, email: user.email });
    return { ok: true };
  }

  private setSession(profile: UserProfile, token?: string): void {
    this.currentUser.set(profile);
    this.safeSet(SESSION_KEY, JSON.stringify(profile));
    if (token) {
      this.safeSet(TOKEN_KEY, token);
    }
  }

  private loadSession(): UserProfile | null {
    const raw = this.safeGet(SESSION_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as UserProfile;
      return parsed?.email && parsed?.name ? parsed : null;
    } catch {
      return null;
    }
  }

  private loadUsers(): StoredUser[] {
    const raw = this.safeGet(USERS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as StoredUser[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private saveUsers(users: StoredUser[]): void {
    this.safeSet(USERS_KEY, JSON.stringify(users));
  }

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  // Fallback local quando o backend não estiver rodando.
  private hashSimple(value: string): string {
    let hash = 5381;
    for (let i = 0; i < value.length; i++) {
      hash = (hash * 33) ^ value.charCodeAt(i);
    }
    return `demo_${(hash >>> 0).toString(16)}`;
  }

  private safeGet(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private safeSet(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignora ambientes sem localStorage
    }
  }

  private safeRemove(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignora ambientes sem localStorage
    }
  }
}
