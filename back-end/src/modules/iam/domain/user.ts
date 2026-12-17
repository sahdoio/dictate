export type User = { id: string; email: string; name: string; passwordHash: string };

/** Public view of a user: what the API returns and what the token carries. */
export type AuthUser = { id: string; email: string; name: string };

export abstract class UserRepository {
  abstract findByEmail(email: string): Promise<User | null>;
  abstract findById(id: string): Promise<User | null>;
}
