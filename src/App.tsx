import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { Loader2 } from 'lucide-react';
import { auth, db } from './firebase.js';
import { AuthPage } from './components/AuthPage';
import { DakBoxLogo } from './components/DakBoxLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MailboxHome } from './components/MailboxHome';
import { ThemeProvider } from './contexts/ThemeContext';
import {
  clearUrlToParam,
  parseComposeToFromUrl,
  peekPendingComposeTo,
  storePendingComposeTo,
} from './utils/composeDeepLink';
import { UserDirectoryEntry } from './utils/dakboxAuth';
import {
  handleFirestoreError,
  isPermissionError,
  OperationType,
} from './utils/firestoreErrors';
import { upsertSavedAccount } from './utils/savedAccounts';

function DakBoxShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [registrationHold, setRegistrationHold] = useState(false);
  const registrationHoldRef = useRef(false);
  const [directoryProfile, setDirectoryProfile] =
    useState<UserDirectoryEntry | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [prefillLoginEmail, setPrefillLoginEmail] = useState<string | null>(
    null
  );
  const [pendingComposeTo, setPendingComposeTo] = useState<string | null>(() => {
    const fromUrl = parseComposeToFromUrl();
    if (fromUrl) {
      storePendingComposeTo(fromUrl);
      return fromUrl;
    }
    return peekPendingComposeTo();
  });
  const [fatalError, setFatalError] = useState<Error | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  useEffect(() => {
    const fromUrl = parseComposeToFromUrl();
    if (fromUrl) {
      storePendingComposeTo(fromUrl);
      setPendingComposeTo(fromUrl);
      clearUrlToParam();
    }
  }, []);

  const loadDirectoryProfile = async (currentUser: User) => {
    setProfileLoading(true);
    const userDocPath = `users/${currentUser.uid}`;
    let resolvedDakboxEmail = '';

    try {
      const userSnap = await getDoc(doc(db, 'users', currentUser.uid));
      if (userSnap.exists()) {
        const userData = userSnap.data() as {
          dakboxEmail?: string;
          email?: string;
        };
        resolvedDakboxEmail = (
          userData.dakboxEmail ||
          userData.email ||
          ''
        )
          .toLowerCase()
          .trim();
      }
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.GET, userDocPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
        setProfileLoading(false);
        return;
      }
    }

    if (!resolvedDakboxEmail && currentUser.email) {
      const fallbackEmail = currentUser.email.toLowerCase().trim();
      if (fallbackEmail.endsWith('@dakbox.com')) {
        resolvedDakboxEmail = fallbackEmail;
      }
    }

    if (!resolvedDakboxEmail) {
      setDirectoryProfile(null);
      setProfileLoading(false);
      return;
    }

    const docPath = `user_directory/${resolvedDakboxEmail}`;
    try {
      const snap = await getDoc(doc(db, 'user_directory', resolvedDakboxEmail));
      if (snap.exists()) {
        const entry = snap.data() as UserDirectoryEntry;
        setDirectoryProfile(entry);
        upsertSavedAccount({
          dakboxEmail: entry.email || resolvedDakboxEmail,
          displayName: entry.displayName || resolvedDakboxEmail,
          avatarUrl: entry.avatarUrl ?? null,
          avatarColor: entry.avatarColor ?? null,
          avatarEmoji: entry.avatarEmoji ?? null,
        });
      } else {
        setDirectoryProfile(null);
      }
    } catch (error) {
      if (isPermissionError(error)) {
        try {
          handleFirestoreError(error, OperationType.GET, docPath);
        } catch (wrapped) {
          setFatalError(wrapped as Error);
        }
      }
    } finally {
      setProfileLoading(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        setAuthNotice(null);
        setPrefillLoginEmail(null);
        if (!registrationHoldRef.current) {
          void loadDirectoryProfile(nextUser);
        }
      } else {
        setDirectoryProfile(null);
        setProfileLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-4 p-6 transition-colors">
        <DakBoxLogo size="lg" />
        <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
          <span>Initializing DakBox...</span>
        </div>
      </div>
    );
  }

  if (!user || registrationHold) {
    return (
      <AuthPage
        authNotice={authNotice}
        initialLoginEmail={prefillLoginEmail}
        pendingComposeTo={pendingComposeTo}
        onDismissAuthNotice={() => setAuthNotice(null)}
        onClearInitialLoginEmail={() => setPrefillLoginEmail(null)}
        onRegistrationStart={() => {
          registrationHoldRef.current = true;
          setRegistrationHold(true);
        }}
        onRegistrationCancel={() => {
          registrationHoldRef.current = false;
          setRegistrationHold(false);
        }}
        onRegistered={() => {
          registrationHoldRef.current = false;
          setRegistrationHold(false);
          if (auth.currentUser) {
            void loadDirectoryProfile(auth.currentUser);
          }
        }}
      />
    );
  }

  return (
    <MailboxHome
      firebaseUser={user}
      directoryProfile={directoryProfile}
      profileLoading={profileLoading}
      pendingComposeTo={pendingComposeTo}
      onPendingComposeHandled={() => setPendingComposeTo(null)}
      onProfileUpdated={(updated) => setDirectoryProfile(updated)}
      onSignedOutWithNotice={(message, nextLoginEmail) => {
        setAuthNotice(message);
        setPrefillLoginEmail(nextLoginEmail ?? null);
      }}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <DakBoxShell />
      </ErrorBoundary>
    </ThemeProvider>
  );
}
