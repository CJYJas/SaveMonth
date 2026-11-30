import { verifyToken as clerkVerifyToken } from "@clerk/backend";

export type VerifyTokenResult =
  | { ok: true; userId: string }
  | { ok: false; status: 401; error: "unauthorized" };

export type TokenVerifier = (token: string) => Promise<VerifyTokenResult>;

/** Extract Bearer token from headers case-insensitively. */
export function extractBearerToken(
  headers: Readonly<Record<string, string | undefined>>,
): string | null {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "authorization" && typeof value === "string") {
      const match = /^Bearer\s+(.+)$/i.exec(value.trim());
      const token = match?.[1]?.trim();
      return token && token.length > 0 ? token : null;
    }
  }
  return null;
}

/** Verify a Clerk JWT and return only the verified subject (`sub`) userId. */
export function createClerkVerifier(
  secretKey: string | undefined = process.env.CLERK_SECRET_KEY,
): TokenVerifier {
  return async (token: string): Promise<VerifyTokenResult> => {
    if (!secretKey) {
      return { ok: false, status: 401, error: "unauthorized" };
    }

    try {
      const payload = await clerkVerifyToken(token, { secretKey });
      if (typeof payload.sub === "string" && payload.sub.length > 0) {
        return { ok: true, userId: payload.sub };
      }
      return { ok: false, status: 401, error: "unauthorized" };
    } catch {
      return { ok: false, status: 401, error: "unauthorized" };
    }
  };
}
