export type AuthRedirectPurpose = 'signup' | 'recovery';
export function authRedirectUrl(options?: { native?: boolean; origin?: string; purpose?: AuthRedirectPurpose }): string;
export function parseAuthRedirect(link: string): null | {
  url: URL;
  code: string;
  tokenHash: string;
  accessToken: string;
  refreshToken: string;
  type: string;
  errorDescription: string;
  hasAuthPayload: boolean;
  isRecovery: boolean;
  isSignupConfirmation: boolean;
  key: string;
};
export function emailConfirmationStatus(profileIsActive: boolean | null | undefined): 'approved' | 'pending' | 'unverified';
