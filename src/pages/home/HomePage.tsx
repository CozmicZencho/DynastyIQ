import { Navigate, useLocation, useNavigate } from "react-router";
import { Cloud, HardDrive } from "lucide-react";

import { LogoMark, Wordmark } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSessionStore } from "@/stores/sessionStore";

/** Where the user was headed before the home page, if anywhere. */
function destination(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("/welcome") ? from : "/";
}

/** The first screen at launch: choose how to sign in before opening a dynasty. */
export function HomePage() {
  const mode = useSessionStore((state) => state.mode);
  const signIn = useSessionStore((state) => state.signIn);
  const location = useLocation();
  const navigate = useNavigate();
  const next = destination(location.state);

  if (mode !== null) return <Navigate to={next} replace />;

  return (
    <main className="flex h-full items-center justify-center overflow-y-auto px-6 py-10">
      <div className="flex w-full max-w-sm flex-col items-center gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <LogoMark className="h-16 w-20" />
          <h1>
            <Wordmark className="text-4xl" />
          </h1>
          <p className="text-sm text-muted-foreground">Your College Football dynasty, by the numbers.</p>
        </div>

        <Card className="w-full">
          <CardHeader>
            <CardTitle>Welcome</CardTitle>
            <CardDescription>Choose how to sign in.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Button
              size="lg"
              onClick={() => {
                signIn("local");
                navigate(next, { replace: true });
              }}
            >
              <HardDrive />
              Login Locally
            </Button>
            <Button size="lg" variant="outline" disabled aria-describedby="online-login-note">
              <Cloud />
              Login Online
            </Button>
            <p id="online-login-note" className="text-center text-xs text-muted-foreground">
              Online accounts are coming in a later version. Local use keeps everything on this computer.
            </p>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
