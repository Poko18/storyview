import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

type Org = { login: string; avatar: string };

declare module "next-auth" {
  interface Session {
    login?: string;
    orgs: Org[];
  }
}

const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub({ authorization: { params: { scope: "read:user user:email read:org" } } })],
  callbacks: {
    // ponytail: orgs are read once at sign-in and kept in the session cookie. Refetch per request if they must stay fresh.
    async jwt({ token, account, profile }) {
      if (account?.access_token) {
        const response = await fetch("https://api.github.com/user/orgs", {
          headers: { Authorization: `Bearer ${account.access_token}` },
        });
        const orgs: { login: string; avatar_url: string }[] = response.ok ? await response.json() : [];
        token.orgs = orgs.map((org) => ({ login: org.login, avatar: org.avatar_url }));
        token.login = profile?.login;
      }
      return token;
    },
    session({ session, token }) {
      session.orgs = (token.orgs as Org[] | undefined) ?? [];
      session.login = token.login as string | undefined;
      return session;
    },
  },
});

export { auth, handlers, signIn, signOut };
export type { Org };
