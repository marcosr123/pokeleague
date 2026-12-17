import { HttpErrorResponse } from '@angular/common/http';
import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injectable, PLATFORM_ID, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthApiService } from '../api/auth-api.service';
import {
  ApiUser,
  AuthResponse,
  StoreRole,
  StoreSummary,
  UserCreateInput,
} from '../api/api.models';
import { StoresApiService } from '../api/stores-api.service';

const activeStoreStorageKey = 'pokeleague.activeStoreId';

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly authApi = inject(AuthApiService);
  private readonly storesApi = inject(StoresApiService);
  private readonly platformId = inject(PLATFORM_ID);
  readonly isBrowser = isPlatformBrowser(this.platformId);

  readonly user = signal<ApiUser | null>(null);
  readonly accessToken = signal<string | null>(null);
  readonly stores = signal<StoreSummary[]>([]);
  readonly activeStoreId = signal<string | null>(null);
  readonly activeStore = computed(
    () => this.stores().find((store) => store.id === this.activeStoreId()) ?? null,
  );
  readonly initialized = signal(false);
  readonly message = signal('');

  private initialization?: Promise<void>;
  private storeLoad?: Promise<StoreSummary[]>;
  private refreshOperation?: Promise<boolean>;

  initialize(): Promise<void> {
    if (!this.isBrowser) {
      this.initialized.set(true);
      return Promise.resolve();
    }
    if (!this.initialization) {
      this.initialization = this.refreshAccessToken()
        .then(() => undefined)
        .catch((error: unknown) => {
          this.message.set('Não foi possível restaurar sua sessão.');
        })
        .finally(() => this.initialized.set(true));
    }
    return this.initialization;
  }

  async login(credentials: { email: string; password: string }): Promise<void> {
    this.setSession(await firstValueFrom(this.authApi.login(credentials)));
  }

  async register(input: UserCreateInput): Promise<void> {
    this.setSession(await firstValueFrom(this.authApi.register(input)));
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.authApi.logout());
    } finally {
      this.clear();
    }
  }

  refreshAccessToken(): Promise<boolean> {
    if (this.refreshOperation) return this.refreshOperation;
    this.refreshOperation = firstValueFrom(this.authApi.refresh())
      .then((response) => {
        this.setSession(response);
        return true;
      })
      .catch((error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401) {
          this.clear();
          return false;
        }
        throw error;
      })
      .finally(() => {
        this.refreshOperation = undefined;
      });
    return this.refreshOperation;
  }

  async loadStores(force = false): Promise<StoreSummary[]> {
    if (!this.isBrowser || !this.user()) return [];
    if (this.storeLoad && !force) return this.storeLoad;
    this.storeLoad = firstValueFrom(this.storesApi.list()).then((stores) => {
      this.stores.set(stores);
      const savedId = window.localStorage.getItem(activeStoreStorageKey);
      const selected =
        stores.find((store) => store.id === this.activeStoreId()) ??
        stores.find((store) => store.id === savedId) ??
        stores[0] ??
        null;
      this.activeStoreId.set(selected?.id ?? null);
      if (selected) {
        window.localStorage.setItem(activeStoreStorageKey, selected.id);
      } else {
        window.localStorage.removeItem(activeStoreStorageKey);
      }
      return stores;
    }).finally(() => {
      this.storeLoad = undefined;
    });
    return this.storeLoad;
  }

  selectStore(storeId: string): void {
    if (!this.stores().some((store) => store.id === storeId)) return;
    this.activeStoreId.set(storeId);
    if (this.isBrowser) window.localStorage.setItem(activeStoreStorageKey, storeId);
  }

  canAccessStore(roles: readonly StoreRole[]): boolean {
    const user = this.user();
    if (user?.platformRole === 'PLATFORM_ADMIN') return true;
    const role = this.activeStore()?.memberRole;
    return role !== null && role !== undefined && roles.includes(role);
  }

  defaultRoute(): string {
    return this.user()?.player ? '/jogador/visao-geral' : '/loja/dashboard';
  }

  reportError(message: string): void {
    this.message.set(message);
  }

  clearMessage(): void {
    this.message.set('');
  }

  clear(): void {
    this.user.set(null);
    this.accessToken.set(null);
    this.stores.set([]);
    this.activeStoreId.set(null);
    this.storeLoad = undefined;
    if (this.isBrowser) window.localStorage.removeItem(activeStoreStorageKey);
  }

  private setSession(response: AuthResponse): void {
    this.user.set(response.user);
    this.accessToken.set(response.accessToken);
    this.stores.set([]);
    this.activeStoreId.set(null);
    this.storeLoad = undefined;
    this.clearMessage();
  }
}
