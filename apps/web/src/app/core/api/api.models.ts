export type PlatformRole = 'PLATFORM_ADMIN';

export type StoreRole =
  | 'STORE_OWNER'
  | 'STORE_ORGANIZER'
  | 'STORE_FINANCE'
  | 'STORE_JUDGE';

export type StoreStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';

export type TournamentStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';

export type RegistrationStatus =
  | 'PENDING_PAYMENT'
  | 'CONFIRMED'
  | 'WAITLIST'
  | 'CANCELLED'
  | 'EXPIRED';

export type PaymentStatus =
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED';

export type EventType =
  | 'LEAGUE_CHALLENGE'
  | 'LEAGUE_CUP'
  | 'WEEKLY_LEAGUE'
  | 'CASUAL'
  | 'CUSTOM';

export interface PlayerProfile {
  id: string;
  firstName: string;
  lastName: string;
  birthYear: number;
  playId: string | null;
}

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole | null;
  player: PlayerProfile | null;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  user: ApiUser;
}

export interface StoreSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  status: StoreStatus;
  memberRole: StoreRole | null;
  pixKey?: string | null;
  pixInstructions?: string | null;
}

export interface StoreDashboard {
  participantCount: number;
  pendingPayments?: number;
  deckListCount?: number;
}

export interface StoreMember {
  id: string;
  userId: string;
  role: StoreRole;
  createdAt: string;
  user: { name: string; email: string };
}

export interface MemberCandidate {
  id: string;
  name: string;
  email: string;
  alreadyMember: boolean;
}

export interface StoreCreateInput {
  name: string;
  slug: string;
  description?: string | null;
  logoUrl?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pixKey?: string | null;
  pixInstructions?: string | null;
}

export type StoreUpdateInput = Partial<StoreCreateInput> & {
  status?: StoreStatus;
};

export interface Tournament {
  id: string;
  storeId: string;
  name: string;
  slug: string | null;
  description: string | null;
  eventType: EventType;
  startsAt: string;
  registrationStartsAt: string | null;
  registrationEndsAt: string | null;
  maxParticipants: number;
  occupiedParticipants?: number;
  entryFeeCents: number;
  format: string;
  requiresDeckList: boolean;
  deckListDeadline: string | null;
  paymentDeadlineHours: number;
  status: TournamentStatus;
  createdAt: string;
  updatedAt: string;
  store: { id: string; name: string; slug: string };
}

export interface TournamentCreateInput {
  storeId: string;
  name: string;
  description?: string | null;
  startsAt: string;
  maxParticipants: number;
  entryFeeCents: number;
  format: string;
  eventType: EventType;
  registrationStartsAt?: string;
  registrationEndsAt?: string;
  requiresDeckList?: boolean;
  deckListDeadline?: string;
  paymentDeadlineHours?: number;
  slug?: string;
}

export type TournamentUpdateInput = Partial<
  Omit<TournamentCreateInput, 'storeId' | 'registrationStartsAt' | 'registrationEndsAt' | 'deckListDeadline'>
> & {
  registrationStartsAt?: string | null;
  registrationEndsAt?: string | null;
  deckListDeadline?: string | null;
};

export interface PaymentReview {
  id: string;
  paymentId: string;
  reviewerId: string;
  status: PaymentStatus;
  reason: string | null;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  registrationId: string;
  amountCents: number;
  status: PaymentStatus;
  proofOriginalName: string | null;
  proofMimeType: string | null;
  proofSize: number | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
  reviews?: PaymentReview[];
}

export interface StorePaymentQueueItem {
  tournament: { id: string; name: string };
  participant: {
    id: string;
    firstNameSnapshot: string | null;
    lastNameSnapshot: string | null;
    entryFeeCents: number;
    player: { firstName: string; lastName: string };
  };
  payment: {
    id: string;
    status: PaymentStatus;
    proofOriginalName: string | null;
    reviewedAt: string | null;
  };
}

export interface DeckListVersion {
  id: string;
  version: number;
  originalName: string;
  mimeType: string;
  fileSize: number;
  sha256: string | null;
  uploadedById: string | null;
  createdAt: string;
  uploadedBy?: { id: string; name: string } | null;
}

export interface DeckList {
  id: string;
  registrationId: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  status: 'NOT_SUBMITTED' | 'SUBMITTED' | 'REPLACED';
  submittedAt: string;
  updatedAt: string;
  versions: DeckListVersion[];
  registration?: {
    id: string;
    player: { firstName: string; lastName: string; playId: string | null };
  };
}

export interface TournamentRegistration {
  id: string;
  tournamentId: string;
  playerId: string;
  status: RegistrationStatus;
  entryFeeCents: number;
  paymentDeadline: string | null;
  reservationExpiresAt: string | null;
  createdAt: string;
  tournament: Tournament;
  payments: PaymentRecord[];
  deckList: DeckList | null;
}

export interface ParticipantRegistration {
  id: string;
  status: RegistrationStatus;
  firstNameSnapshot: string | null;
  lastNameSnapshot: string | null;
  birthYearSnapshot: number | null;
  playIdSnapshot: string | null;
  entryFeeCents: number;
  paymentDeadline?: string | null;
  createdAt: string;
  player: PlayerProfile & {
    user: { id: string; name: string; email: string };
  };
  payments?: Array<{
    id: string;
    status: PaymentStatus;
    proofOriginalName: string | null;
    reviewedAt: string | null;
  }>;
}

export interface PaymentInstructions {
  pixKey: string | null;
  pixInstructions: string | null;
  amountCents: number;
  paymentDeadline: string | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface UserCreateInput {
  name: string;
  email: string;
  password: string;
  birthDate: string;
  pokemonPlayerId: string;
}
