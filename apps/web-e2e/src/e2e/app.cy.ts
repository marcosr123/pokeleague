describe('PokéLeague authentication', () => {
  beforeEach(() => {
    cy.intercept('POST', '/api/auth/refresh', {
      statusCode: 401,
      body: { message: 'Sessão não encontrada.' },
    });

    cy.visit('/entrar');
    cy.get('ng-component').should('not.have.attr', 'ngh');
  });

  it('shows validation and reports rejected credentials', () => {
    cy.intercept('POST', '/api/auth/login', {
      statusCode: 401,
      body: { message: 'Credenciais inválidas.' },
    }).as('login');

    cy.get('button[type="submit"]').should('be.disabled');
    cy.get('input[formControlName="email"]').type('jogador@example.test');
    cy.get('input[formControlName="password"]').type('senha-invalida');
    cy.get('button[type="submit"]').click();

    cy.wait('@login');
    cy.get('[role="alert"]').should('contain.text', 'Credenciais inválidas.');
    cy.location('pathname').should('eq', '/entrar');
  });

  it('keeps the Material login usable and visibly themed on a narrow screen', () => {
    cy.viewport(320, 640);
    cy.get('.auth-workspace').should('exist');
    cy.document().then((document) => {
      expect(document.documentElement.lang).to.equal('pt-BR');
      expect(document.documentElement.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
      expect(getComputedStyle(document.documentElement).getPropertyValue('--mat-sys-primary').trim()).to.equal('#a28aff');
    });

    cy.get('input[formControlName="email"]').should('have.attr', 'required');
    cy.get('input[formControlName="email"]')
      .focus()
      .closest('mat-form-field')
      .find('.mdc-notched-outline__leading')
      .should('have.css', 'border-color', 'rgb(162, 138, 255)');

    cy.get('input[formControlName="email"]').type('invalido').blur();
    cy.get('mat-error').should('contain.text', 'Informe um e-mail válido.');
    cy.get('input[formControlName="email"]').should('have.attr', 'aria-invalid', 'true');
    cy.get('input[formControlName="password"]').type('senha-de-teste');
    cy.get('input[formControlName="email"]').clear().type('jogador@example.test');
    cy.get('button[type="submit"]')
      .should('be.enabled')
      .and('have.css', 'color', 'rgb(255, 255, 255)');
    cy.get('button[type="submit"]').then(($button) => {
      const background = getComputedStyle($button[0]).backgroundImage;
      const colors = [...background.matchAll(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/g)];
      expect(colors).to.have.length(2);
      for (const [, red, green, blue] of colors) {
        const channels = [red, green, blue].map((value) => {
          const channel = Number(value) / 255;
          return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
        expect(1.05 / (luminance + 0.05)).to.be.at.least(4.5);
      }
    });
  });

  it('redirects after login and loads the player area from API responses', () => {
    cy.intercept('POST', '/api/auth/login', {
      statusCode: 201,
      body: {
        accessToken: 'e2e-access-token',
        tokenType: 'Bearer',
        user: {
          id: 'e2e-player',
          name: 'Jogador de teste',
          email: 'jogador@example.test',
          platformRole: null,
          player: {
            id: 'e2e-profile',
            firstName: 'Jogador',
            lastName: 'Teste',
            birthYear: 2000,
            playId: '00000000',
          },
        },
      },
    }).as('login');
    cy.intercept('GET', '/api/public/tournaments*', []).as('tournaments');
    cy.intercept('GET', '/api/players/me/registrations', []).as('registrations');

    cy.get('input[formControlName="email"]').type('jogador@example.test');
    cy.get('input[formControlName="password"]').type('senha-de-teste');
    cy.get('button[type="submit"]').click();

    cy.wait('@login');
    cy.wait('@tournaments');
    cy.wait('@registrations');
    cy.location('pathname').should('eq', '/jogador/visao-geral');
    cy.contains('Nenhum próximo torneio disponível').should('be.visible');
  });
});

describe('PokéLeague authenticated layout', () => {
  const player = {
    id: 'player-user',
    name: 'Jogador de teste',
    email: 'jogador@example.test',
    platformRole: null,
    player: {
      id: 'profile', firstName: 'Jogador', lastName: 'Teste',
      birthYear: 2000, playId: null,
    },
  };
  const stores = [
    { id: 'finance', name: 'Loja Financeiro', slug: 'financeiro', memberRole: 'STORE_FINANCE',
      description: null, logoUrl: null, address: null, city: null, state: null, status: 'ACTIVE' },
    { id: 'judge', name: 'Loja Juiz', slug: 'juiz', memberRole: 'STORE_JUDGE',
      description: null, logoUrl: null, address: null, city: null, state: null, status: 'ACTIVE' },
  ];

  beforeEach(() => {
    cy.intercept('POST', '/api/auth/refresh', {
      accessToken: 'e2e-access-token', tokenType: 'Bearer', user: player,
    });
    cy.intercept('POST', '/api/auth/logout', { message: 'Sessão encerrada.' }).as('logout');
    cy.intercept('GET', '/api/stores', stores).as('stores');
    for (const store of stores) {
      cy.intercept('GET', `/api/stores/${store.id}`, store);
      cy.intercept('GET', `/api/stores/${store.id}/dashboard`, { participantCount: 0 });
      cy.intercept('GET', `/api/tournaments/store/${store.id}`, []);
      cy.intercept('GET', `/api/stores/${store.id}/payments`, []);
    }
    cy.intercept('GET', '/api/public/tournaments*', []);
    cy.intercept('GET', '/api/players/me/registrations', []);
  });

  it('filters navigation by store role and rejects a forbidden route', () => {
    cy.viewport(1280, 800);
    cy.visit('/loja/dashboard', {
      onBeforeLoad: (window) => window.localStorage.setItem('pokeleague.activeStoreId', 'finance'),
    });
    cy.get('.side-nav').should('be.visible');
    cy.contains('.side-nav a', 'Dashboard').should('have.attr', 'aria-current', 'page');
    cy.contains('.side-nav a', 'Pagamentos').should('be.visible').click();
    cy.location('pathname').should('eq', '/loja/pagamentos');
    cy.contains('.side-nav a', 'Deck lists').should('not.exist');

    cy.get('mat-select').click();
    cy.contains('mat-option', 'Loja Juiz').click();
    cy.get('.mat-mdc-select-panel').should('not.exist');
    cy.location('pathname').should('eq', '/loja/dashboard');
    cy.get('mat-select').should('contain.text', 'Loja Juiz');
    cy.contains('.side-nav a', 'Deck lists').should('be.visible');
    cy.contains('.side-nav a', 'Pagamentos').should('not.exist');
    cy.window().its('localStorage').invoke('getItem', 'pokeleague.activeStoreId').should('eq', 'judge');
    cy.get('main').should('contain.text', 'Loja Juiz');
    cy.get('mat-select').click();
    cy.contains('mat-option', 'Loja Financeiro').click();
    cy.get('.mat-mdc-select-panel').should('not.exist');
    cy.get('main').should('contain.text', 'Loja Financeiro').and('not.contain.text', 'Loja Juiz');
    cy.get('mat-select').click();
    cy.contains('mat-option', 'Loja Juiz').click();
    cy.get('main').should('contain.text', 'Loja Juiz');

    cy.visit('/loja/configuracoes');
    cy.location('pathname').should('eq', '/loja/dashboard');
    cy.get('[role="alert"]').should('contain.text', 'Seu papel não permite acessar esta área');
  });

  it('opens and closes the mobile drawer, navigates, and logs out through the user menu', () => {
    cy.viewport(320, 640);
    cy.visit('/jogador/visao-geral');
    cy.get('ng-component').should('not.have.attr', 'ngh');
    cy.get('.side-nav').should('not.be.visible');
    cy.get('button[aria-label="Abrir navegação"]').click();
    cy.get('.side-nav').should('be.visible');
    cy.get('button[aria-label="Fechar navegação"]').should('have.attr', 'aria-expanded', 'true');
    cy.get('body').type('{esc}');
    cy.get('.side-nav').should('not.be.visible');
    cy.focused().should('have.attr', 'aria-label', 'Abrir navegação');

    cy.get('button[aria-label="Abrir navegação"]').click();
    cy.get('.sidebar').then(($drawer) => {
      expect($drawer[0].getBoundingClientRect().width).to.be.lessThan(320);
    });
    cy.document().then((document) => {
      expect(document.elementFromPoint(290, 100)?.classList.contains('mat-drawer-backdrop')).to.equal(true);
    });
    cy.get('.mat-drawer-backdrop').click(290, 36, { force: true });
    cy.get('.side-nav').should('not.be.visible');
    cy.viewport(1280, 800);
    cy.get('.side-nav').should('be.visible');
    cy.viewport(320, 640);
    cy.get('.side-nav').should('not.be.visible');
    cy.get('button[aria-label="Abrir navegação"]').click();
    cy.contains('.side-nav a', 'Meu perfil').click();
    cy.location('pathname').should('eq', '/jogador/perfil');
    cy.get('.side-nav').should('not.be.visible');
    cy.document().then((document) => {
      expect(document.documentElement.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
    });
    cy.get('button[aria-label="Menu do usuário"]').click();
    cy.contains('button[role="menuitem"]', 'Sair').click();
    cy.wait('@logout');
    cy.location('pathname').should('eq', '/entrar');
    cy.get('.sidebar').should('not.exist');
  });

  it('does not show a delayed dashboard response from the previous store', () => {
    cy.intercept('GET', '/api/stores/finance/dashboard', {
      delay: 1500, body: { participantCount: 123 },
    }).as('oldDashboard');
    cy.visit('/loja/dashboard', {
      onBeforeLoad: (window) => window.localStorage.setItem('pokeleague.activeStoreId', 'finance'),
    });
    cy.get('main [role="status"]').should('contain.text', 'Carregando');
    cy.get('@oldDashboard.all').should('have.length', 1);
    cy.get('mat-select').click();
    cy.contains('mat-option', 'Loja Juiz').click();
    cy.get('main').should('contain.text', 'Loja Juiz');
    cy.wait('@oldDashboard');
    cy.get('main').should('contain.text', 'Loja Juiz').and('not.contain.text', '123');
  });

  it('does not display the previous store when loading the selected store fails', () => {
    cy.intercept('GET', '/api/stores/judge/dashboard', {
      statusCode: 500, body: { message: 'Falha ao carregar indicadores.' },
    });
    cy.visit('/loja/dashboard', {
      onBeforeLoad: (window) => window.localStorage.setItem('pokeleague.activeStoreId', 'finance'),
    });
    cy.get('main').should('contain.text', 'Loja Financeiro');
    cy.get('mat-select').click();
    cy.contains('mat-option', 'Loja Juiz').click();
    cy.get('main [role="alert"]').should('be.visible');
    cy.get('main').should('not.contain.text', 'Loja Financeiro');
    cy.get('main').should('not.contain.text', 'Cadastre sua loja');
  });

  it('preserves platform-admin access without a player profile', () => {
    cy.intercept('POST', '/api/auth/refresh', {
      accessToken: 'e2e-access-token', tokenType: 'Bearer',
      user: { ...player, player: null, platformRole: 'PLATFORM_ADMIN' },
    });
    cy.visit('/loja/dashboard');
    cy.contains('.side-nav a', 'Configurações').should('be.visible');
    cy.contains('.side-nav a', 'Pagamentos').should('be.visible');
    cy.contains('.area-switch a', 'Jogador').should('not.exist');
    cy.visit('/jogador/perfil');
    cy.location('pathname').should('eq', '/loja/dashboard');
    cy.get('[role="alert"]').should('contain.text', 'Sua conta não possui um perfil de jogador');
  });
});
