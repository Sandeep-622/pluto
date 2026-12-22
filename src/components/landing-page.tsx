"use client";

import { GoogleSignInButton } from "./google-auth";
import { Icon, MedeulaMark } from "./icon";
import { ThemeToggle } from "./theme-toggle";

export function LandingPage({
  error,
  hasPendingInvite = false,
  showSignIn = true,
  onDismissError,
  onCredential,
  onError
}: {
  error: string;
  hasPendingInvite?: boolean;
  showSignIn?: boolean;
  onDismissError: () => void;
  onCredential: (credential: string) => void;
  onError: (message: string) => void;
}) {
  return <div className="landing-shell">
    <header className="landing-header">
      <div className="brand">
        <MedeulaMark />
        <span>medeula<span className="brand-dot">.</span></span>
      </div>
      <div className="landing-header-actions">
        <ThemeToggle />
      </div>
    </header>

    <main className="landing-main">
      <section className="landing-intro greeting-container">
        <h1 className="greeting"><span className="greeting-first-line">Hey Doc, What&apos;s on your</span><br />clinical <em>radar?</em></h1>
      </section>

      <section className="landing-card" aria-label="Sign in to Medeula">
        <div className="landing-card-eyebrow">{hasPendingInvite ? "STUDY GROUP INVITE" : "GOOGLE AUTHENTICATION"}</div>
        <h2>{hasPendingInvite ? "Join your study group" : "Sign in to continue"}</h2>
        <p className="landing-card-copy">
          {hasPendingInvite
            ? "Sign in with Google to open the study group chat directly."
            : "Sign in with your Google account to open the reading room and start asking questions."}
        </p>

        {error && <div className="request-error landing-error" role="alert">
          <span>{error}</span>
          <button type="button" aria-label="Dismiss message" onClick={onDismissError}><Icon name="close" size={14} /></button>
        </div>}

        <div className="landing-signin-slot">
          {showSignIn
            ? <GoogleSignInButton onCredential={onCredential} onError={onError} />
            : <div className="google-signin-wrap" aria-hidden="true" />}
        </div>

        <p className="landing-card-note">
          <Icon name="check" size={13} />
          <span>Any verified Google account is welcome.</span>
        </p>
      </section>
    </main>

  </div>;
}
