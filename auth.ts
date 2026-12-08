import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";

type Org = { login: string; avatar: string; installation: number };

declare module "next-auth" {
  interface Session {
    login?: string;
    orgs: Org[];
  }
}

const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub],
  callbacks: {
    // ponytail: installations are read once at sign-in and kept in the session cookie. Refetch per request if they must stay fresh.
    async jwt({ token, account, profile }) {
      if (account?.access_token) {
        const response = await fetch("https://api.github.com/user/installations?per_page=100", {
          headers: { Authorization: `Bearer ${account.access_token}` },
        });
        const body: { installations: { id: number; account: { login: string; avatar_url: string } }[] } = response.ok
          ? await response.json()
          : { installations: [] };
        token.orgs = body.installations.map(({ id, account }) => ({
          login: account.login,
          avatar: account.avatar_url,
          installation: id,
        }));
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
