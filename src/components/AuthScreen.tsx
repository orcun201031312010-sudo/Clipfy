import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import type { PublicUser } from '../../shared/types';
import { api, setAuthToken } from '../lib/api';
import {
  signInWithGooglePopup,
  signOutFirebase,
  syncUserProfileToFirestore,
} from '../lib/firebase';
import { SpatialCard3D } from './ui/SpatialCard3D';

interface AuthScreenProps {
  initialError?: string | null;
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthScreen({ initialError = null, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [hasUsers, setHasUsers] = useState<boolean>(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    setError(initialError);
  }, [initialError]);

  useEffect(() => {
    api
      .bootstrapStatus()
      .then((res) => setHasUsers(Boolean(res?.hasUsers)))
      .catch(() => setHasUsers(false));
  }, []);

  async function handleDemoAdmin() {
    setError(null);
    setLoading(true);
    try {
      const res = await api.demoAdminLogin();
      if (!res?.token || !res?.user?.id) {
        throw new Error('Instant demo login did not return a valid user session.');
      }
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthToken(null);
      setError(err instanceof Error ? err.message : 'Instant demo login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setLoading(true);
    try {
      const googleRes = await signInWithGooglePopup();
      if (!googleRes?.idToken) {
        throw new Error('Google sign-in did not return an ID token.');
      }
      const exchanged = await api.exchangeFirebaseToken(googleRes.idToken);
      if (!exchanged?.token || !exchanged?.user?.id) {
        throw new Error('Google sign-in did not return a valid user profile.');
      }
      setAuthToken(exchanged.token);
      await syncUserProfileToFirestore(exchanged.user);
      onAuthenticated(exchanged.user);
    } catch (err) {
      setAuthToken(null);
      await signOutFirebase();
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await api.register({ name, email, password })
          : await api.login({ email, password });
      if (!res?.token || !res?.user?.id) {
        throw new Error('Sign-in did not return a valid user account.');
      }
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setAuthToken(null);
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen bg-[#09090B] text-[#FAFAFA] flex items-center justify-center p-6 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 spatial-aurora"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 spatial-cyber-grid"
      />

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-md"
      >
        <SpatialCard3D variant="cyan" className="p-6 sm:p-8 space-y-6 rounded-2xl">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#06B6D4]/25 to-[#10B981]/20 border border-[#06B6D4]/40 flex items-center justify-center text-[#06B6D4] font-display font-bold text-base shadow-[0_0_20px_rgba(6,182,212,0.25)]">
                C
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#FAFAFA]">
                  Clipfy
                </h1>
                <p className="text-xs text-[#A1A1AA]">
                  Creator OS for Content Rewards
                </p>
              </div>
            </div>
            <p className="text-sm text-[#A1A1AA] pt-2">
              Audit campaign briefs, uncover top-performing competitor clips, and launch compliant short-form remixes.
            </p>
          </div>

          {!hasUsers && (
            <div className="p-4 rounded-xl bg-[#06B6D4]/10 border border-[#06B6D4]/30 space-y-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#06B6D4] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#FAFAFA]">
                    Fresh Workspace Ready
                  </p>
                  <p className="text-xs text-[#A1A1AA]">
                    First user receives Admin privileges and 100 starting credits automatically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDemoAdmin}
                disabled={loading}
                className="btn-shimmer w-full py-2.5 px-4 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Instant Admin Demo Login
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[#FAFAFA] font-medium text-sm transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-white/10" />
            <span className="shrink-0 mx-3 text-xs text-[#71717A]">or email</span>
            <div className="flex-grow border-t border-white/10" />
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#09090B]/90 border border-white/10 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white/10 text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white/10 text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-xs font-medium text-[#A1A1AA]">
                  Creator Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#A1A1AA]">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="creator@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="auth-password" className="block text-xs font-medium text-[#A1A1AA]">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-shimmer w-full py-2.5 px-4 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {loading
                ? 'Authenticating...'
                : mode === 'register'
                ? 'Create Clipfy Account'
                : 'Sign In to Workspace'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </SpatialCard3D>
      </motion.div>
    </div>
  );
}
