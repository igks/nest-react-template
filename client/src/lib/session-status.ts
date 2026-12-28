export const SessionStatus = {
  Loading: 'loading',
  LoggedIn: 'logged-in',
  MustChangePassword: 'must-change-password',
  LoggedOut: 'logged-out',
  Unreachable: 'unreachable',
} as const;

export type SessionStatus = (typeof SessionStatus)[keyof typeof SessionStatus];
