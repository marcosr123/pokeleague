import type { PlatformRole } from '../../generated/prisma/enums.js';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  platformRole: PlatformRole | null;
  player: {
    id: string;
    firstName: string;
    lastName: string;
    birthYear: number;
    playId: string | null;
  } | null;
}
