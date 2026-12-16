import type { Role } from '../contracts/index.js';

declare global {
  namespace Express {
    /** The signed-in staff member (set by the `authenticate` middleware). */
    interface AuthUser {
      id: string;
      name: string;
      email: string;
      role: Role;
    }

    interface Request {
      user?: AuthUser;
      /** Values parsed by the `validate` middleware. */
      valid?: { body?: unknown; query?: unknown; params?: unknown };
    }
  }
}

export {};
