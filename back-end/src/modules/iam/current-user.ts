/**
 * The MVP runs with a single demo user. Sign-up and login are future work (see P2 issues);
 * everything user-scoped already goes through this id so adding real identity is a local change.
 */
export const DEMO_USER_ID = 'demo';

export const currentUserId = (): string => DEMO_USER_ID;
