export type AuthTokenProvider = () => Promise<string | null>;

let tokenProvider: AuthTokenProvider | null = null;

export function registerAuthTokenProvider(
  provider: AuthTokenProvider | null,
): void {
  tokenProvider = provider;
}

export function hasAuthTokenProvider(): boolean {
  return tokenProvider !== null;
}

export async function getAuthToken(): Promise<string | null> {
  if (!tokenProvider) return null;
  try {
    return await tokenProvider();
  } catch {
    return null;
  }
}
