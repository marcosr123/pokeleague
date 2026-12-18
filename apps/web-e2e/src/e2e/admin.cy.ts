describe('PokéLeague store administration', () => {
  const user = {
    id: 'owner', name: 'Pessoa Proprietária', email: 'owner@example.test',
    platformRole: null, player: null,
  };
  const store = {
    id: 'store', name: 'Loja Teste', slug: 'loja', memberRole: 'STORE_OWNER',
    description: null, logoUrl: null, address: null, city: null, state: null,
    status: 'ACTIVE', pixKey: null, pixInstructions: null,
  };
  const tournament = {
    id: 'tournament', storeId: store.id, name: 'Copa Teste', slug: null,
    description: null, eventType: 'CUSTOM', startsAt: '2035-01-01T12:00:00Z',
    registrationStartsAt: null, registrationEndsAt: null, maxParticipants: 32,
    occupiedParticipants: 1, entryFeeCents: 1500, format: 'Standard',
    requiresDeckList: false, deckListDeadline: null, paymentDeadlineHours: 120,
    status: 'DRAFT', createdAt: '2029-01-01T00:00:00Z', updatedAt: '2029-01-01T00:00:00Z',
    store: { id: store.id, name: store.name, slug: store.slug },
  };
  const participant = {
    id: 'registration', status: 'WAITLIST', firstNameSnapshot: null,
    lastNameSnapshot: null, birthYearSnapshot: null, playIdSnapshot: null,
    entryFeeCents: 1500, createdAt: '2029-01-01T00:00:00Z',
    player: {
      id: 'player', firstName: 'Ana', lastName: 'Teste', birthYear: 2000, playId: '12345',
      user: { id: 'player-user', name: 'Ana Teste', email: 'ana@example.test' },
    },
    payments: [{ id: 'payment', status: 'UNDER_REVIEW', proofOriginalName: 'comprovante.pdf', reviewedAt: null }],
  };
  const owner = {
    id: 'owner-member', userId: 'owner', role: 'STORE_OWNER', createdAt: '2029-01-01T00:00:00Z',
    user: { name: 'Pessoa Proprietária', email: 'owner@example.test' },
  };

  beforeEach(() => {
    cy.intercept('POST', '/api/auth/refresh', {
      accessToken: 'e2e-access-token', tokenType: 'Bearer', user,
    });
    cy.intercept('GET', '/api/stores', [store]);
    cy.intercept('GET', '/api/stores/store', store);
    cy.intercept('GET', '/api/stores/store/dashboard', {
      participantCount: 1, pendingPayments: 1, deckListCount: 1,
    });
    cy.intercept('GET', '/api/tournaments/store/store', [tournament]);
    cy.intercept('GET', '/api/tournaments/tournament/participants', [participant]);
    cy.intercept('GET', '/api/stores/store/payments', []);
    cy.intercept('GET', '/api/tournaments/tournament/deck-lists', []);
    cy.intercept('GET', '/api/stores/store/members', [owner]);
    cy.intercept('GET', '/api/stores/store/audit', []);
  });

  it('creates, edits, publishes and cancels a tournament', () => {
    let tournaments = [tournament];
    cy.intercept('GET', '/api/tournaments/store/store', (request) => request.reply(tournaments));
    cy.intercept('POST', '/api/tournaments', (request) => {
      expect(request.body).to.include({ storeId: 'store', name: 'Novo torneio', requiresDeckList: true });
      tournaments = [...tournaments, { ...tournament, ...request.body, id: 'new' }];
      request.reply(tournaments[1]);
    }).as('create');
    cy.intercept('PATCH', '/api/tournaments/new', (request) => {
      expect(request.body.name).to.equal('Torneio editado');
      tournaments = tournaments.map((item) => item.id === 'new' ? { ...item, ...request.body } : item);
      request.reply(tournaments[1]);
    }).as('edit');
    cy.intercept('PATCH', '/api/tournaments/new/status', (request) => {
      tournaments = tournaments.map((item) => item.id === 'new' ? { ...item, status: request.body.status } : item);
      request.reply(tournaments[1]);
    }).as('status');

    cy.visit('/loja/torneios');
    cy.contains('button', 'Criar torneio').click();
    cy.get('[formControlName="name"]').type('Novo torneio');
    cy.get('[formControlName="startsAt"]').type('2035-02-01T10:00');
    cy.get('mat-slide-toggle button[role="switch"]').click().should('have.attr', 'aria-checked', 'true');
    cy.contains('button', 'Salvar torneio').click();
    cy.wait('@create');
    cy.contains('[role="status"]', 'Torneio criado').should('be.visible');
    cy.contains('tr', 'Novo torneio').contains('button', 'Editar').click();
    cy.get('[formControlName="name"]').clear().type('Torneio editado');
    cy.contains('button', 'Salvar torneio').click();
    cy.wait('@edit');
    cy.contains('tr', 'Torneio editado').contains('button', 'Publicar').click();
    cy.wait('@status').its('request.body.status').should('eq', 'PUBLISHED');
    cy.contains('tr', 'Torneio editado').contains('button', 'Cancelar').click();
    cy.wait('@status').its('request.body.status').should('eq', 'CANCELLED');
    cy.contains('tr', 'Torneio editado').should('contain.text', 'Cancelado');
  });

  it('filters participants, switches tournaments and keeps scrolling inside the table on mobile', () => {
    cy.intercept('GET', '/api/tournaments/store/store', [
      tournament, { ...tournament, id: 'second', name: 'Segunda Copa' },
    ]);
    cy.intercept('GET', '/api/tournaments/second/participants', []);
    cy.viewport(320, 640);
    cy.visit('/loja/participantes');
    cy.contains('tr', 'Ana Teste').should('contain.text', 'Lista de espera').and('contain.text', 'Em análise');
    cy.contains('mat-label', 'Buscar participante').click();
    cy.get('input[type="search"]').type('ausente');
    cy.contains('Nenhum participante corresponde').should('be.visible');
    cy.get('input[type="search"]').clear();
    cy.get('.table-scroll').then(($table) => {
      expect($table[0].scrollWidth).to.be.greaterThan($table[0].clientWidth);
    });
    cy.get('mat-sidenav-content').then(($content) => {
      expect($content[0].scrollWidth).to.be.at.most($content[0].clientWidth);
    });
    cy.get('main mat-select').click();
    cy.contains('mat-option', 'Segunda Copa').click();
    cy.contains('Nenhum participante corresponde').should('be.visible');
  });

  it('hides financial data and blocks payments for a judge', () => {
    const judgeStore = { ...store, memberRole: 'STORE_JUDGE' };
    cy.intercept('GET', '/api/stores', [judgeStore]);
    cy.intercept('GET', '/api/stores/store', judgeStore);
    cy.visit('/loja/participantes');
    cy.contains('tr', 'Ana Teste').should('be.visible').and('not.contain.text', 'Em análise');
    cy.get('main th').should('not.contain.text', 'Pagamento');
    cy.visit('/loja/pagamentos');
    cy.location('pathname').should('eq', '/loja/dashboard');
    cy.get('[role="alert"]').should('contain.text', 'Seu papel não permite acessar esta área');
  });

  it('downloads proof, inspects reviews and approves or rejects payments', () => {
    let queue = ['one', 'two'].map((id) => ({
      tournament: { id: 'tournament', name: 'Copa Teste' },
      participant: {
        id: `registration-${id}`, firstNameSnapshot: id === 'one' ? 'Ana' : 'Bia',
        lastNameSnapshot: 'Teste', entryFeeCents: 1500, player: { firstName: 'Ana', lastName: 'Teste' },
      },
      payment: { id, status: 'UNDER_REVIEW', proofOriginalName: 'comprovante.pdf', reviewedAt: null },
    }));
    cy.intercept('GET', '/api/stores/store/payments', (request) => request.reply(queue));
    cy.intercept('GET', '/api/payments/one/proof', 'comprovante').as('proof');
    cy.intercept('GET', '/api/payments/one/reviews', [{
      id: 'review', status: 'REJECTED', reason: 'Imagem ilegível', createdAt: '2029-01-01T00:00:00Z',
    }]).as('reviews');
    cy.intercept('POST', '/api/payments/one/approve', (request) => {
      queue = queue.filter((item) => item.payment.id !== 'one');
      request.reply({});
    }).as('approve');
    cy.intercept('POST', '/api/payments/two/reject', (request) => {
      expect(request.body.reason).to.equal('Comprovante inválido');
      queue = queue.filter((item) => item.payment.id !== 'two');
      request.reply({});
    }).as('reject');
    cy.visit('/loja/pagamentos');
    cy.window().then((window) => cy.stub(window.HTMLAnchorElement.prototype, 'click').as('download'));
    cy.contains('.payment-row', 'Ana Teste').contains('button', 'Comprovante').click();
    cy.wait('@proof');
    cy.get('@download').should('have.been.called');
    cy.contains('.payment-row', 'Ana Teste').contains('button', 'Histórico').click();
    cy.wait('@reviews');
    cy.contains('Imagem ilegível').should('be.visible');
    cy.contains('.payment-row', 'Ana Teste').contains('button', 'Aprovar').click();
    cy.wait('@approve');
    cy.contains('[role="status"]', 'Pagamento aprovado').should('be.visible');
    cy.contains('.payment-row', 'Bia Teste').contains('button', 'Rejeitar').click();
    cy.get('textarea[name="rejectionReason"]').type('Comprovante inválido');
    cy.contains('button', 'Confirmar rejeição').click();
    cy.wait('@reject');
    cy.contains('[role="status"]', 'Pagamento rejeitado').should('be.visible');
    cy.contains('Nenhum pagamento encontrado').should('be.visible');
  });

  it('downloads deck versions and all available exports', () => {
    const version = {
      id: 'version', version: 2, originalName: 'deck.txt', mimeType: 'text/plain',
      fileSize: 10, sha256: null, uploadedById: null, createdAt: '2029-01-01T00:00:00Z',
    };
    cy.intercept('GET', '/api/tournaments/tournament/deck-lists', [{
      id: 'deck', registrationId: 'registration', originalName: 'deck.txt',
      status: 'SUBMITTED', submittedAt: '2029-01-01T00:00:00Z', versions: [version],
      registration: { id: 'registration', player: participant.player },
    }]);
    cy.intercept('GET', '/api/registrations/registration/deck-list/versions/2/file', 'deck').as('deck');
    cy.intercept('GET', '/api/tournaments/tournament/participants/export*', 'export').as('participantsExport');
    cy.intercept('GET', '/api/tournaments/tournament/deck-lists/export', 'zip').as('deckExport');
    cy.visit('/loja/deck-lists');
    cy.window().then((window) => cy.stub(window.HTMLAnchorElement.prototype, 'click').as('download'));
    cy.contains('.deck-row', 'Ana Teste').should('contain.text', 'deck.txt').contains('button', 'Baixar').click();
    cy.wait('@deck');
    cy.get('@download').should('have.been.called');
    cy.visit('/loja/exportacoes');
    cy.window().then((window) => cy.stub(window.HTMLAnchorElement.prototype, 'click').as('exportDownload'));
    for (const [label, format] of [['Baixar TOM CSV', 'tom'], ['Baixar CSV', 'csv'], ['Baixar XLSX', 'xlsx']]) {
      cy.contains('button', label).click();
      cy.wait('@participantsExport').its('request.query.format').should('eq', format);
    }
    cy.contains('button', 'Baixar ZIP de deck lists').click();
    cy.wait('@deckExport');
    cy.get('@exportDownload').should('have.callCount', 4);
  });

  it('updates store settings, manages members, protects the last owner and shows audit entries', () => {
    let members = [owner];
    const candidate = { id: 'candidate', name: 'Bia Teste', email: 'bia@example.test', alreadyMember: false };
    cy.intercept('PATCH', '/api/stores/store', (request) => {
      expect(request.body.name).to.equal('Loja Atualizada');
      request.reply({ ...store, ...request.body });
    }).as('saveStore');
    cy.intercept('GET', '/api/stores/store/members', (request) => request.reply(members));
    cy.intercept('GET', '/api/stores/store/members/candidate*', candidate).as('candidate');
    cy.intercept('POST', '/api/stores/store/members', (request) => {
      expect(request.body).to.deep.equal({ userId: 'candidate', role: 'STORE_ORGANIZER' });
      const member = { id: 'new-member', userId: 'candidate', role: request.body.role,
        createdAt: '2029-01-01T00:00:00Z', user: { name: candidate.name, email: candidate.email } };
      members = [...members, member];
      request.reply(member);
    }).as('add');
    cy.intercept('PATCH', '/api/stores/store/members/new-member', (request) => {
      expect(request.body.role).to.equal('STORE_JUDGE');
      members = members.map((member) => member.id === 'new-member' ? { ...member, role: request.body.role } : member);
      request.reply(members[1]);
    }).as('role');
    cy.intercept('DELETE', '/api/stores/store/members/new-member', (request) => {
      const removed = members[1];
      members = [owner];
      request.reply(removed);
    }).as('remove');
    cy.intercept('GET', '/api/stores/store/audit', [{
      id: 'audit', action: 'STORE_UPDATED', entityType: 'Store', entityId: 'store',
      actorId: 'owner', metadata: null, createdAt: '2029-01-01T00:00:00Z',
    }]);

    cy.visit('/loja/configuracoes');
    cy.get('[formControlName="name"]').clear().type('Loja Atualizada');
    cy.contains('button', 'Salvar alterações').click();
    cy.wait('@saveStore');
    cy.contains('Configurações da loja atualizadas').should('be.visible');
    cy.contains('tr', 'Pessoa Proprietária').contains('button', 'Remover').should('be.disabled');
    cy.get('[formControlName="email"]').type(candidate.email);
    cy.contains('button', 'Buscar conta').click();
    cy.wait('@candidate');
    cy.contains('button', 'Adicionar funcionário').click();
    cy.wait('@add');
    cy.contains('tr', 'Bia Teste').find('mat-select').click();
    cy.contains('mat-option', 'Juiz').click();
    cy.wait('@role');
    cy.contains('tr', 'Bia Teste').should('contain.text', 'Juiz').contains('button', 'Remover').click();
    cy.wait('@remove');
    cy.contains('tr', 'Bia Teste').should('not.exist');
    cy.contains('STORE_UPDATED').should('be.visible');
  });
});
