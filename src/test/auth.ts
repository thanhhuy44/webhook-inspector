import { eq } from "drizzle-orm";

import { db } from "@/db";
import { type Workspace, workspaces } from "@/db/schema/workspace";
import { auth } from "@/lib/auth";

export interface AuthenticatedTestSession {
  headers: Headers;
  workspace: Workspace;
  user: { id: string; email: string; name: string };
}

export const createAuthenticatedTestSession =
  async (): Promise<AuthenticatedTestSession> => {
    const email = `${crypto.randomUUID()}@example.com`;
    const password = "test-password-123";
    const name = "API Test Operator";
    await auth.api.signUpEmail({ body: { email, password, name } });
    const signedIn = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    });
    const cookieHeader = signedIn.headers
      .getSetCookie()
      .map((cookie: string): string => cookie.split(";")[0] ?? "")
      .filter((cookie: string): boolean => cookie.length > 0)
      .join("; ");
    if (!cookieHeader) {
      throw new Error("Sign-in did not return a session cookie");
    }
    const headers = new Headers({ cookie: cookieHeader });
    const session = await auth.api.getSession({ headers });
    if (!session?.user) {
      throw new Error("Session cookie did not resolve to a user");
    }
    const [workspace] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, session.user.id))
      .limit(1);
    if (!workspace) {
      throw new Error("Authenticated test session has no workspace");
    }
    return {
      headers,
      workspace,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
      },
    };
  };
