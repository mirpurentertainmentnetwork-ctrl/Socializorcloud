import { Cloud, FolderSync, HardDrive, ShieldCheck } from 'lucide-react';

interface SignInScreenProps {
  onGoogleSignIn: () => void;
  onEnterDemo: () => void;
  isSigningIn: boolean;
  errorMessage: string | null;
  needsReconnectOnly?: boolean;
  userEmail?: string | null;
}

export function SignInScreen({
  onGoogleSignIn,
  onEnterDemo,
  isSigningIn,
  errorMessage,
  needsReconnectOnly = false,
  userEmail,
}: SignInScreenProps) {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm p-7 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Socializor Cloud
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Personal cloud workspace
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {needsReconnectOnly
              ? 'Reconnect your Google Drive session'
              : 'Sign in to access your cloud drive'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {needsReconnectOnly && userEmail
              ? `Your session for ${userEmail} needs a fresh Google Drive authorization to continue syncing your file index.`
              : 'Your file bytes are stored uncompressed in a Telegram channel, while your personal folder hierarchy syncs directly to your Google Drive.'}
          </p>
        </div>

        <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300 pt-1">
          <div className="flex items-start gap-2.5">
            <FolderSync className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>Per-user index synced via Google Drive appDataFolder</span>
          </div>
          <div className="flex items-start gap-2.5">
            <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>Automatic 18 MB chunking for files of any size</span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>Server-side Telegram Bot proxy keeps tokens protected</span>
          </div>
        </div>

        {errorMessage && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
            {errorMessage}
          </div>
        )}

        <div className="space-y-3 pt-1">
          <button
            type="button"
            onClick={onGoogleSignIn}
            disabled={isSigningIn}
            className="gsi-material-button w-full"
          >
            <div className="gsi-material-button-state"></div>
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  ></path>
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  ></path>
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  ></path>
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  ></path>
                  <path fill="none" d="M0 0h48v48H0z"></path>
                </svg>
              </div>
              <span className="gsi-material-button-contents">
                {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
              </span>
              <span style={{ display: 'none' }}>Sign in with Google</span>
            </div>
          </button>

          <button
            type="button"
            onClick={onEnterDemo}
            className="w-full h-10 rounded-full border border-slate-200 dark:border-slate-700 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors"
          >
            Explore Demo Workspace
          </button>
        </div>
      </div>
    </div>
  );
}
