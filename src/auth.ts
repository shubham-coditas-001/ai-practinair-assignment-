import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { verifyCredentials } from "@/server/auth/credentials";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      authorize: async (c, request) => {
        // The last hop is the one our proxy added; earlier ones can be forged to dodge the lockout.
        const ip = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
        return verifyCredentials(String(c.email ?? ""), String(c.password ?? ""), ip);
      },
    }),
  ],
  callbacks: {
    jwt: ({ token, user }) => (user ? { ...token, sub: user.id } : token),
    session: ({ session, token }) => ({ ...session, user: { ...session.user, id: token.sub! } }),
  },
});
