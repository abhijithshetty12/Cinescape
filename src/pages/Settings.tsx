import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Globe2, LockKeyhole, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { db } from '../config/firebase.ts';
import { doc, getDoc } from 'firebase/firestore';
import { setMemberProfileVisibility } from '../services/socialService.ts';

type ProfileVisibility = 'public' | 'private';

const Settings: React.FC = () => {
  const { user } = useAuth();
  const [visibility, setVisibility] = useState<ProfileVisibility>('public');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user?.uid) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void getDoc(doc(db, 'users', user.uid))
      .then(async (snapshot) => {
        const data = snapshot.data();
        const savedVisibility: ProfileVisibility = data?.profileVisibility === 'private' ? 'private' : 'public';
        if (active) setVisibility(savedVisibility);
        if (data?.profileVisibility !== 'private' && !('profileVisibility' in (data || {}))) {
          await setMemberProfileVisibility(user, 'public');
        }
      })
      .catch(() => {
        if (active) setError('Could not load your privacy settings.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const changeVisibility = async (nextVisibility: ProfileVisibility) => {
    if (!user?.uid || saving || visibility === nextVisibility) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await setMemberProfileVisibility(user, nextVisibility);
      setVisibility(nextVisibility);
      setMessage(nextVisibility === 'public' ? 'Your profile is now public.' : 'Your profile is now private.');
    } catch {
      setError('Could not update your privacy settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const isPublic = visibility === 'public';

  return (
    <main className="min-h-screen overflow-x-clip bg-black px-4 pb-16 pt-20 text-white sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-3xl">
        <Link
          to="/profile"
          className="mb-5 inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-zinc-500 transition hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Profile
        </Link>

        <header className="mb-6 flex items-center gap-3.5 sm:mb-7">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-rose-400/20 bg-rose-500/10 text-rose-200">
            <Shield className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[9px] font-black uppercase tracking-[.2em] text-rose-300/75">Account</p>
            <h1 className="mt-0.5 text-2xl font-black tracking-tight sm:text-3xl">Settings</h1>
            <p className="mt-1 text-xs text-zinc-400 sm:text-sm">Manage how your Cinescape profile appears to members.</p>
          </div>
        </header>

        <section
          aria-labelledby="privacy-heading"
          className="rounded-3xl border border-white/[0.08] bg-[#050505]/95 p-4 shadow-[0_20px_70px_rgba(0,0,0,.45)] backdrop-blur-2xl sm:p-6"
        >
          <div className="mb-4 flex items-center gap-2 sm:mb-5">
            <LockKeyhole className="h-4 w-4 text-rose-300" />
            <h2 id="privacy-heading" className="text-sm font-bold text-white">Privacy</h2>
          </div>

          {loading ? (
            <div role="status" className="py-10 text-center text-xs text-zinc-500">
              Loading privacy settings…
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      isPublic
                        ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300'
                        : 'border-white/[0.08] bg-white/[0.035] text-zinc-400'
                    }`}
                  >
                    {isPublic ? <Globe2 className="h-4 w-4" /> : <LockKeyhole className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white">Profile visibility</h3>
                    <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-400">
                      {isPublic
                        ? 'Your profile can appear in member search and discovery. Public collections and shared activity can be viewed by signed-in members.'
                        : 'Your profile is hidden from member search, discovery, public collections, and community activity.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3 sm:shrink-0 sm:justify-end sm:border-t-0 sm:pt-0">
                  <span
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                      isPublic
                        ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                        : 'border-white/10 bg-white/[0.04] text-zinc-400'
                    }`}
                  >
                    {saving ? 'Saving…' : isPublic ? 'Public' : 'Private'}
                  </span>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isPublic}
                    aria-label="Make profile public"
                    disabled={saving || !user?.uid}
                    onClick={() => void changeVisibility(isPublic ? 'private' : 'public')}
                    className="inline-flex min-h-11 min-w-12 cursor-pointer items-center justify-end focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span
                      className={`relative block h-7 w-12 rounded-full border transition-colors duration-200 ${
                        isPublic ? 'border-emerald-400/40 bg-emerald-500/75' : 'border-white/15 bg-zinc-800'
                      }`}
                    >
                      <span
                        className={`pointer-events-none absolute left-0.5 top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          isPublic ? 'translate-x-[22px]' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>

              <div className="mt-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5 text-xs leading-relaxed text-zinc-500 sm:p-4">
                Your public profile includes your scene, profile links, Top Five picks, ratings, recent watch history, taste matches, lists, and activity. Set your profile to private here to hide it from other members.
              </div>
            </>
          )}

          {message && (
            <p role="status" className="mt-4 text-xs font-medium text-emerald-300">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="mt-4 text-xs font-medium text-red-300">
              {error}
            </p>
          )}
        </section>
      </div>
    </main>
  );
};

export default Settings;