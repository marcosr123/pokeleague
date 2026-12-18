import { CommonModule } from '@angular/common';
import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import {
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { StoreRole } from './core/api/api.models';
import { getApiErrorMessage } from './core/api/api-error';
import { SessionService } from './core/auth/session.service';

interface NavigationItem {
  label: string;
  path: string;
  icon: string;
  roles?: readonly StoreRole[];
}

@Component({
  imports: [
    CommonModule,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatButtonModule,
    MatDividerModule,
    MatFormFieldModule,
    MatIconModule,
    MatListModule,
    MatMenuModule,
    MatSelectModule,
    MatSidenavModule,
    MatToolbarModule,
  ],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App implements OnDestroy {
  private readonly router = inject(Router);
  private readonly breakpointObserver = inject(BreakpointObserver);
  readonly session = inject(SessionService);
  private readonly navigationSubscription: Subscription;
  readonly isMobile = signal(false);
  readonly mobileNavOpen = signal(false);

  isStoreArea = this.router.url.startsWith('/loja');
  isAuthRoute = this.router.url.startsWith('/entrar');
  private readonly playerNavigation: NavigationItem[] = [
    { label: 'Visão geral', path: '/jogador/visao-geral', icon: '▦' },
    { label: 'Explorar torneios', path: '/jogador/torneios', icon: '♜' },
    { label: 'Minhas inscrições', path: '/jogador/inscricoes', icon: '▣' },
    { label: 'Pagamentos', path: '/jogador/pagamentos', icon: '$' },
    { label: 'Deck lists', path: '/jogador/deck-lists', icon: '▤' },
    { label: 'Meu perfil', path: '/jogador/perfil', icon: '♙' },
  ];
  private readonly storeNavigation: NavigationItem[] = [
    { label: 'Dashboard', path: '/loja/dashboard', icon: '▦' },
    {
      label: 'Torneios',
      path: '/loja/torneios',
      icon: '♜',
      roles: ['STORE_OWNER', 'STORE_ORGANIZER'],
    },
    {
      label: 'Participantes',
      path: '/loja/participantes',
      icon: '♟',
      roles: [
        'STORE_OWNER',
        'STORE_ORGANIZER',
        'STORE_FINANCE',
        'STORE_JUDGE',
      ],
    },
    {
      label: 'Pagamentos',
      path: '/loja/pagamentos',
      icon: '$',
      roles: ['STORE_OWNER', 'STORE_FINANCE'],
    },
    {
      label: 'Deck lists',
      path: '/loja/deck-lists',
      icon: '▤',
      roles: ['STORE_OWNER', 'STORE_ORGANIZER', 'STORE_JUDGE'],
    },
    {
      label: 'Exportações',
      path: '/loja/exportacoes',
      icon: '⇩',
      roles: [
        'STORE_OWNER',
        'STORE_ORGANIZER',
        'STORE_FINANCE',
        'STORE_JUDGE',
      ],
    },
    {
      label: 'Configurações',
      path: '/loja/configuracoes',
      icon: '⚙',
      roles: ['STORE_OWNER'],
    },
  ];

  get navigation(): NavigationItem[] {
    if (!this.isStoreArea) {
      return this.session.user()?.player ? this.playerNavigation : [];
    }
    return this.storeNavigation.filter(
      (item) => !item.roles || this.session.canAccessStore(item.roles),
    );
  }

  constructor() {
    this.navigationSubscription = this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => {
        this.isStoreArea = event.urlAfterRedirects.startsWith('/loja');
        this.isAuthRoute = event.urlAfterRedirects.startsWith('/entrar');
        this.mobileNavOpen.set(false);
      });

    if (this.session.isBrowser) {
      this.navigationSubscription.add(
        this.breakpointObserver.observe('(max-width: 700px)').subscribe((state) => {
          this.isMobile.set(state.matches);
          if (!state.matches) this.mobileNavOpen.set(false);
        }),
      );
      void this.session
        .initialize()
        .then(() => this.session.loadStores())
        .catch((error: unknown) =>
          this.session.reportError(getApiErrorMessage(error)),
        );
    }
  }

  ngOnDestroy(): void {
    this.navigationSubscription.unsubscribe();
  }

  selectStore(storeId: string): void {
    this.session.selectStore(storeId);
    this.session.clearMessage();
    void this.router.navigateByUrl('/loja/dashboard');
  }

  async logout(): Promise<void> {
    try {
      await this.session.logout();
    } catch (error: unknown) {
      this.session.reportError(getApiErrorMessage(error));
    }
    await this.router.navigateByUrl('/entrar');
  }
}
