export interface DemoTournament {
  id: string;
  name: string;
  store: string;
  date: string;
  time: string;
  players: number;
  capacity: number;
  price: string;
  format: string;
  status: 'Inscrições abertas' | 'Poucas vagas';
  description: string;
}

export const DEMO_TOURNAMENTS: DemoTournament[] = [
  {
    id: 'regional',
    name: 'Regional Challenge',
    store: 'Poké Center São Luís',
    date: '20 DEZ, 2026',
    time: '10:00',
    players: 42,
    capacity: 64,
    price: 'R$ 35,00',
    format: 'Standard',
    status: 'Inscrições abertas',
    description: 'Um torneio competitivo no formato Standard, aberto a todos os jogadores.',
  },
  {
    id: 'league',
    name: 'League Challenge',
    store: 'Arena Pokémon',
    date: '22 DEZ, 2026',
    time: '14:00',
    players: 18,
    capacity: 32,
    price: 'R$ 25,00',
    format: 'Standard',
    status: 'Inscrições abertas',
    description: 'Participe de mais uma etapa da liga local.',
  },
  {
    id: 'cup',
    name: 'League Cup',
    store: 'Poké Center São Luís',
    date: '10 JAN, 2027',
    time: '09:00',
    players: 58,
    capacity: 64,
    price: 'R$ 50,00',
    format: 'Standard',
    status: 'Poucas vagas',
    description: 'Dispute pontos e enfrente os melhores jogadores da região.',
  },
];

export interface DemoParticipant {
  name: string;
  playerId: string;
  status: 'Confirmado' | 'Pendente';
}

export const DEMO_PARTICIPANTS: DemoParticipant[] = [
  { name: 'João Silva', playerId: '123456789', status: 'Confirmado' },
  { name: 'Ana Costa', playerId: '987654321', status: 'Confirmado' },
  { name: 'Pedro Santos', playerId: '456789123', status: 'Pendente' },
  { name: 'Lucas Oliveira', playerId: '789123456', status: 'Confirmado' },
];
