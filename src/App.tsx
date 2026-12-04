import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { InspectionProvider } from "@/lib/inspection-context";
import { registerAuthTokenProvider } from "@/lib/auth-token";
import { flushPendingPhotoSync } from "@/lib/media-store";
import { useAuth0 } from "@auth0/auth0-react";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import { Button } from "./components/ui/button.tsx";
import { usePWAUpdate } from "@/hooks/usePWAUpdate";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { Analytics } from "@vercel/analytics/react"

const queryClient = new QueryClient();

function getAuthReturnPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

const App = () => {
  const {
    isAuthenticated,
    isLoading,
    error,
    loginWithRedirect,
    logout,
    getIdTokenClaims,
    getAccessTokenSilently,
  } = useAuth0();
  usePWAUpdate();
  useNetworkStatus();
  const [authTimedOut, setAuthTimedOut] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setAuthTimedOut(false);
      return;
    }

    const timeout = window.setTimeout(() => setAuthTimedOut(true), 15000);
    return () => window.clearTimeout(timeout);
  }, [isLoading]);

  useEffect(() => {
    if (!isAuthenticated) {
      registerAuthTokenProvider(null);
      return;
    }

    registerAuthTokenProvider(async () => {
      if (import.meta.env.VITE_AUTH0_AUDIENCE) {
        return getAccessTokenSilently();
      }
      const claims = await getIdTokenClaims();
      return claims?.__raw ?? null;
    });

    void flushPendingPhotoSync();
    window.dispatchEvent(new Event("inspectra:auth-ready"));

    const handleOnline = () => {
      void flushPendingPhotoSync();
      window.dispatchEvent(new Event("inspectra:auth-ready"));
    };
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [isAuthenticated, getAccessTokenSilently, getIdTokenClaims]);

  if (error || authTimedOut) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-xl font-display font-bold text-foreground mb-3">
          Unable to initialize authentication
        </h1>
        <p className="max-w-md text-sm text-muted-foreground mb-2">
          Check that Auth0 allows this local URL as a callback URL and web
          origin, then reload the page.
        </p>
        {error && (
          <p className="max-w-md text-xs text-destructive mb-5">
            {error.message}
          </p>
        )}
        {!error && authTimedOut && (
          <p className="max-w-md text-xs text-muted-foreground mb-5">
            Auth0 did not respond within 15 seconds.
          </p>
        )}
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <Analytics />
        {isAuthenticated ? (
          <>
            <header className="flex justify-end p-4 fixed w-full pointer-events-none">
              <Button
                variant="outline"
                size="sm"
                className="pointer-events-auto"
                onClick={() =>
                  logout({ logoutParams: { returnTo: window.location.origin } })
                }
              >
                Log out
              </Button>
            </header>
            <InspectionProvider>
              <BrowserRouter>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/inspection/:inspectionId" element={<Index />} />
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </BrowserRouter>
            </InspectionProvider>
          </>
        ) : (
          <div className="min-h-screen flex flex-col items-center justify-center px-6 py-12 animate-slide-up">
            <h1 className="text-2xl font-display font-bold text-foreground text-center mb-10">
              <img src="/logo.png" width={200} />
            </h1>

            <div className="w-full max-w-xs space-y-3">
              <Button
                className="w-full h-14 text-base font-display font-semibold"
                size="lg"
                onClick={() =>
                  loginWithRedirect({ appState: { returnTo: getAuthReturnPath() } })
                }
              >
                SIGN IN
              </Button>

              <Button
                variant="outline"
                className="w-full h-14 text-base font-display border-primary/30 text-primary hover:bg-primary/10 hover:text-white"
                size="lg"
                onClick={() =>
                  loginWithRedirect({
                    appState: { returnTo: getAuthReturnPath() },
                    authorizationParams: { screen_hint: "signup" },
                  })
                }
              >
                SIGN UP
              </Button>
            </div>
          </div>
        )}
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
