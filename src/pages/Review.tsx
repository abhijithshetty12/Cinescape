import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Film, MessageSquareText, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import ReviewList from '../components/ReviewList.tsx';

const Review: React.FC = () => {
  const { user } = useAuth();
  const userId = user?.uid;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (!userId) {
    return (
      <main className="relative isolate flex min-h-[100dvh] items-center justify-center overflow-hidden bg-black px-4 py-14 text-[#F7F8F8] sm:px-6 font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',Helvetica,Arial,sans-serif]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-1/4 top-1/4 h-[300px] w-[300px] rounded-full bg-[#2563EB]/10 blur-[120px]" />
          <div className="absolute bottom-1/4 right-1/4 h-[300px] w-[300px] rounded-full bg-[#A1A1AA]/5 blur-[120px]" />
        </div>

        <section className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-[#1B1D22] bg-[#0B0B0C]/80 p-6 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl sm:p-10">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-xl border border-[#1B1D22] bg-[#111214] text-[#2563EB]">
            <MessageSquareText className="h-6 w-6" />
          </div>
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-medium text-[#A1A1AA]">
            <Sparkles className="h-4 w-4" />
            Your cinema journal
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-[#F7F8F8] sm:text-4xl">Your reviews, collected.</h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-[#A1A1AA]">
            Sign in to revisit your ratings, edit your thoughts, and share the stories that stayed with you.
          </p>
          <Link
            to="/login"
            className="mt-8 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#2563EB] px-6 text-sm font-medium text-[#F7F8F8] transition-colors hover:bg-[#1D4ED8] active:scale-[0.98] sm:w-auto"
          >
            <Film className="h-4 w-4" />
            Sign in to view reviews
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="relative isolate min-h-[100dvh] overflow-x-hidden bg-black px-4 pb-20 pt-6 text-[#F7F8F8] sm:px-6 sm:pb-24 sm:pt-10 lg:px-8 font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Display','SF_Pro_Text','Helvetica_Neue',Helvetica,Arial,sans-serif]">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-0 h-[400px] w-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2563EB]/5 blur-[120px]" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl">
        <header className="mb-8 overflow-hidden rounded-2xl border border-[#1B1D22] bg-[#0B0B0C]/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl sm:mb-12 sm:rounded-3xl">
          <div className="px-6 py-8 sm:px-10 sm:py-10">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-xl">
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#1B1D22] bg-[#111214] px-3 py-1 text-[11px] font-medium text-[#A1A1AA]">
                  <MessageSquareText className="h-3.5 w-3.5 text-green-400" />
                  Your cinema journal
                </div>
                <h1 className="text-4xl font-semibold tracking-tight text-[#F7F8F8] sm:text-5xl">
                  Reviews<span className="text-green-400">.</span>
                </h1>
                <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA] sm:text-base">
                  Every take, every rating, every return to a story — all in one place.
                </p>
              </div>

              <div className="flex items-center gap-4 rounded-xl border border-[#1B1D22] bg-[#111214]/50 px-4 py-3 backdrop-blur-md">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#1B1D22] bg-[#0B0B0C] text-green-400">
                  <Film className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#F7F8F8]">Your personal timeline</p>
                  <p className="mt-0.5 text-[11px] text-[#A1A1AA]">Movies and series you’ve reviewed</p>
                </div>
              </div>
            </div>
          </div>
        </header>

        <section aria-label="Your reviews" className="relative z-10">
          <ReviewList userId={userId} />
        </section>
      </div>
    </main>
  );
};

export default Review;