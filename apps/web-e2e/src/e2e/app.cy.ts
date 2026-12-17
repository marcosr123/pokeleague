describe('PokéLeague authentication', () => {
  beforeEach(() => {
    cy.intercept('POST', '/api/auth/refresh', {
      statusCode: 401,
      body: { message: 'Sessão não encontrada.' },
    });
    cy.visit('/entrar');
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
