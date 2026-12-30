import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading-state";
import { SignInButton } from "@/components/ui/sign-in-button";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useAuth } from "@/lib/auth-context";

const ACCOUNT_URL = "https://perigon.io/settings/account";

/** Header entry for the Perigon account: sign in, or who is signed in. */
export default function AccountMenu() {
  const { authCheckStatus, user, ensureAuthenticated } = useAuth();

  if (authCheckStatus === "idle" || authCheckStatus === "background-checking") {
    return (
      <SignInButton
        user={user}
        isBackgroundChecking={authCheckStatus === "background-checking"}
        onClick={() => void ensureAuthenticated()}
      />
    );
  }

  if (authCheckStatus === "checking") {
    return <LoadingState user={user} message="Signing In..." />;
  }

  if (!user) return null;

  return (
    <Button variant="ghost" size="sm" asChild className="h-8 px-2">
      <a
        href={ACCOUNT_URL}
        target="_blank"
        rel="noopener noreferrer"
        title="Perigon account settings"
      >
        <UserAvatar user={user} />
        <span className="text-xs hidden sm:inline">{user.email}</span>
      </a>
    </Button>
  );
}
