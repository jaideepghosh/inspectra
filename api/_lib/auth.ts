import type { VercelRequest } from "@vercel/node";
import { createRemoteJWKSet, jwtVerify } from "jose";

export class AuthError extends Error {
  status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export interface VerifiedUser {
  sub: string;
  safeUserId: string;
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getJwks(domain: string) {
  let jwks = jwksCache.get(domain);
  if (!jwks) {
    jwks = createRemoteJWKSet(
      new URL(`https://${domain}/.well-known/jwks.json`),
    );
    jwksCache.set(domain, jwks);
  }
  return jwks;
}

function getAuth0Config() {
  const rawDomain =
    process.env.AUTH0_DOMAIN || process.env.VITE_AUTH0_DOMAIN || "";
  const domain = rawDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const clientId =
    process.env.AUTH0_CLIENT_ID || process.env.VITE_AUTH0_CLIENT_ID || "";
  const audience =
    process.env.AUTH0_AUDIENCE || process.env.VITE_AUTH0_AUDIENCE || "";

  const audiences = [clientId, audience].filter(Boolean);
  if (!domain || audiences.length === 0) {
    throw new AuthError(
      "Server Auth0 configuration missing (AUTH0_DOMAIN / AUTH0_CLIENT_ID).",
      500,
    );
  }

  return { domain, audiences };
}

export async function verifyAuth0Request(
  req: Pick<VercelRequest, "headers">,
): Promise<VerifiedUser> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AuthError("Missing or invalid Authorization header.", 401);
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new AuthError("Empty bearer token.", 401);
  }

  const { domain, audiences } = getAuth0Config();

  try {
    const { payload } = await jwtVerify(token, getJwks(domain), {
      issuer: `https://${domain}/`,
      audience: audiences,
    });

    if (!payload.sub) {
      throw new AuthError("Token missing subject claim.", 401);
    }

    return {
      sub: payload.sub,
      safeUserId: payload.sub.replace(/[^a-zA-Z0-9_-]/g, "_"),
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    throw new AuthError("Invalid or expired Auth0 token.", 401);
  }
}
