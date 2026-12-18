describe('PokéLeague player area', () => {
  const user = {
    id: 'player-user', name: 'Ana Teste', email: 'ana@example.test', platformRole: null,
    player: { id: 'player', firstName: 'Ana', lastName: 'Teste', birthYear: 2000, playId: '12345' },
  };
  const tournament = {
    id: 'tournament', storeId: 'store', name: 'Copa Teste', slug: null,
    description: 'Torneio de teste', eventType: 'CUSTOM', startsAt: '2035-01-01T12:00:00Z',
    registrationStartsAt: null, registrationEndsAt: null, maxParticipants: 32,
    occupiedParticipants: 30, entryFeeCents: 1500, format: 'Standard',
    requiresDeckList: true, deckListDeadline: null, paymentDeadlineHours: 24,
    status: 'PUBLISHED', createdAt: '2029-01-01T00:00:00Z', updatedAt: '2029-01-01T00:00:00Z',
    store: { id: 'store', name: 'Loja Teste', slug: 'loja' },
  };
  const registration = {
    id: 'registration', tournamentId: tournament.id, playerId: 'player',
    status: 'PENDING_PAYMENT', entryFeeCents: 1500, paymentDeadline: null,
    reservationExpiresAt: null, createdAt: '2029-01-01T00:00:00Z',
    tournament, payments: [], deckList: null,
  };
  const version = {
    id: 'v1', version: 1, originalName: 'um.txt', mimeType: 'text/plain',
    fileSize: 3, sha256: null, uploadedById: null, createdAt: '2029-01-01T00:00:00Z',
  };
  const deck = {
    id: 'deck', registrationId: registration.id, originalName: 'um.txt',
    mimeType: 'text/plain', fileSize: 3, status: 'SUBMITTED',
    submittedAt: '2029-01-01T00:00:00Z', updatedAt: '2029-01-01T00:00:00Z',
    versions: [version],
  };

  beforeEach(() => {
    cy.intercept('POST', '/api/auth/refresh', {
      accessToken: 'e2e-access-token', tokenType: 'Bearer', user,
    });
    cy.intercept('GET', '/api/stores', []);
    cy.intercept('GET', '/api/public/tournaments*', [tournament]);
    cy.intercept('GET', '/api/players/me/registrations', []);
  });

  it('searches and filters tournaments, registers, and cancels an entry', () => {
    let registered = false;
    cy.intercept('GET', '/api/players/me/registrations', (request) => {
      request.reply(registered ? [registration] : []);
    });
    cy.intercept('POST', '/api/tournaments/tournament/registrations', (request) => {
      registered = true;
      request.reply(registration);
    }).as('register');
    cy.intercept('POST', '/api/tournaments/registrations/registration/cancel', (request) => {
      registered = false;
      request.reply({ ...registration, status: 'CANCELLED' });
    }).as('cancel');

    cy.visit('/jogador/torneios');
    cy.contains('mat-card', 'Copa Teste').should('be.visible');
    cy.get('input[type="search"]').type('inexistente');
    cy.contains('Nenhum torneio encontrado').should('be.visible');
    cy.get('input[type="search"]').clear().type('Loja Teste');
    cy.get('mat-select').click();
    cy.contains('mat-option', 'Poucas vagas').click();
    cy.contains('mat-card', 'Copa Teste').should('be.visible');
    cy.contains('mat-card', 'Copa Teste').contains('button', 'Detalhes').click();
    cy.get('[role="dialog"]').should('have.attr', 'aria-label', 'Detalhes: Copa Teste');
    cy.get('[role="dialog"]').contains('button', 'Confirmar inscrição').click();
    cy.wait('@register');
    cy.contains('Inscrição criada').should('be.visible');
    cy.visit('/jogador/inscricoes');
    cy.contains('tr', 'Copa Teste').should('contain.text', 'Aguardando pagamento')
      .contains('button', 'Cancelar').click();
    cy.wait('@cancel');
    cy.contains('Inscrição cancelada').should('be.visible');
    cy.contains('Você ainda não possui inscrições').should('be.visible');
  });

  it('shows and cancels a waitlist registration', () => {
    cy.viewport(320, 640);
    let cancelled = false;
    cy.intercept('GET', '/api/players/me/registrations', (request) => {
      request.reply(cancelled ? [] : [{ ...registration, status: 'WAITLIST' }]);
    });
    cy.intercept('POST', '/api/tournaments/registrations/registration/cancel', (request) => {
      cancelled = true;
      request.reply({ ...registration, status: 'CANCELLED' });
    }).as('cancelWaitlist');
    cy.visit('/jogador/inscricoes');
    cy.get('.table-scroll').then(($table) => {
      expect($table[0].scrollWidth).to.be.greaterThan($table[0].clientWidth);
    });
    cy.document().then((document) => {
      expect(document.documentElement.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
    });
    cy.get('mat-sidenav-content').then(($content) => {
      expect($content[0].scrollWidth).to.be.at.most($content[0].clientWidth);
    });
    cy.contains('tr', 'Copa Teste').should('contain.text', 'Lista de espera')
      .contains('button', 'Cancelar').click();
    cy.wait('@cancelWaitlist');
    cy.contains('Inscrição cancelada').should('be.visible');
  });

  it('shows registration errors inside the dialog and allows a retry', () => {
    cy.intercept('POST', '/api/tournaments/tournament/registrations', {
      delay: 300, statusCode: 400, body: { message: 'Inscrição indisponível.' },
    }).as('failedRegistration');
    cy.visit('/jogador/torneios');
    cy.contains('mat-card', 'Copa Teste').contains('button', 'Detalhes').click();
    cy.get('[role="dialog"]').contains('button', 'Confirmar inscrição').click();
    cy.get('[role="dialog"]').contains('button', 'Confirmar inscrição').should('be.disabled');
    cy.wait('@failedRegistration');
    cy.get('[role="dialog"] [role="alert"]').should('contain.text', 'Inscrição indisponível.');
    cy.get('[role="dialog"]').contains('button', 'Confirmar inscrição').should('be.enabled');
  });

  it('loads payment instructions and uploads a proof', () => {
    let uploaded = false;
    const payment = {
      id: 'payment', registrationId: registration.id, status: 'UNDER_REVIEW',
      amountCents: 1500, createdAt: '2029-01-01T00:00:00Z', reviews: [], proofOriginalName: 'proof.pdf',
    };
    cy.intercept('GET', '/api/players/me/registrations', (request) => {
      request.reply([{ ...registration, payments: uploaded ? [payment] : [] }]);
    });
    cy.intercept('GET', '/api/registrations/registration/payment', {
      pixKey: 'chave-teste', pixInstructions: 'Envie o comprovante',
    }).as('instructions');
    cy.intercept('POST', '/api/registrations/registration/payment-proof', (request) => {
      expect(request.headers['content-type']).to.contain('multipart/form-data');
      uploaded = true;
      request.reply(payment);
    }).as('proof');
    cy.visit('/jogador/pagamentos');
    cy.contains('button', 'Ver instruções de pagamento').click();
    cy.wait('@instructions');
    cy.contains('chave-teste').should('be.visible');
    cy.get('input[type="file"]').selectFile({
      contents: Cypress.Buffer.from('%PDF-1.7'), fileName: 'proof.pdf', mimeType: 'application/pdf',
    });
    cy.contains('button', 'Enviar comprovante').click();
    cy.wait('@proof');
    cy.contains('Comprovante enviado para análise.').should('be.visible');
    cy.contains('Em análise').should('be.visible');
    cy.contains('button', 'Enviar comprovante').should('not.exist');
  });

  it('uploads a deck list and retrieves and downloads its versions', () => {
    let uploaded = false;
    const updatedDeck = {
      ...deck, originalName: 'dois.txt', status: 'REPLACED',
      versions: [version, { ...version, id: 'v2', version: 2, originalName: 'dois.txt' }],
    };
    cy.intercept('GET', '/api/players/me/registrations', [{ ...registration, deckList: deck }]);
    cy.intercept('GET', '/api/registrations/registration/deck-list', (request) => {
      request.reply(uploaded ? updatedDeck : deck);
    }).as('history');
    cy.intercept('POST', '/api/registrations/registration/deck-list', (request) => {
      expect(request.headers['content-type']).to.contain('multipart/form-data');
      uploaded = true;
      request.reply(updatedDeck);
    }).as('deckUpload');
    cy.intercept('GET', '/api/registrations/registration/deck-list/versions/2/file', 'deck').as('download');
    cy.visit('/jogador/deck-lists');
    cy.wait('@history');
    cy.get('input[type="file"]').selectFile({
      contents: Cypress.Buffer.from('deck'), fileName: 'dois.txt', mimeType: 'text/plain',
    });
    cy.contains('button', 'Enviar nova versão').click();
    cy.wait('@deckUpload');
    cy.contains('Deck list enviada como uma nova versão.').should('be.visible');
    cy.contains('.version-row', 'Versão 1').should('be.visible');
    cy.contains('.version-row', 'Versão 2').should('contain.text', 'dois.txt');
    cy.window().then((window) => cy.stub(window.HTMLAnchorElement.prototype, 'click').as('downloadClick'));
    cy.contains('.version-row', 'Versão 2').contains('button', 'Baixar versão').click();
    cy.wait('@download');
    cy.get('@downloadClick').should('have.been.calledOnce');
  });

  it('validates and saves the profile', () => {
    let profile = { ...user.player, user: { id: user.id, name: user.name, email: user.email } };
    cy.intercept('GET', '/api/players/me', (request) => request.reply(profile));
    cy.intercept('PATCH', '/api/players/me', (request) => {
      expect(request.body).to.include({ firstName: 'Marina', playId: '99999', birthYear: 2000 });
      profile = { ...profile, ...request.body };
      request.reply(profile);
    }).as('profileUpdate');
    cy.visit('/jogador/perfil');
    cy.get('input[formControlName="firstName"]').clear().blur();
    cy.contains('Informe o nome.').should('be.visible');
    cy.contains('button', 'Salvar perfil').should('be.disabled');
    cy.get('input[formControlName="firstName"]').type('Marina');
    cy.get('input[formControlName="playId"]').clear().type('99999');
    cy.contains('button', 'Salvar perfil').click();
    cy.wait('@profileUpdate');
    cy.contains('Perfil atualizado.').should('be.visible');
    cy.contains('Marina Teste').should('be.visible');
  });

  it('keeps the tournament dialog usable and restores focus on mobile', () => {
    cy.viewport(320, 640);
    cy.visit('/jogador/torneios');
    cy.contains('mat-card', 'Copa Teste').contains('button', 'Detalhes').click();
    cy.get('[role="dialog"]').should('be.visible').and('have.attr', 'aria-modal', 'true');
    cy.document().then((document) => {
      expect(document.documentElement.scrollWidth).to.be.at.most(document.documentElement.clientWidth);
    });
    cy.get('mat-sidenav-content').then(($content) => {
      expect($content[0].scrollWidth).to.be.at.most($content[0].clientWidth);
    });
    cy.get('body').type('{esc}');
    cy.get('[role="dialog"]').should('not.exist');
    cy.focused().should('contain.text', 'Detalhes');
  });
});
