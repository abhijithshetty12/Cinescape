import React from "react";

const footerLink =
  "underline decoration-white/25 underline-offset-[3px] transition-colors duration-200 hover:text-white hover:decoration-white/60 focus-ring";

const License: React.FC = () => (
  <footer className="relative z-10 w-full border-t border-white/[0.06] bg-black/70 backdrop-blur-xl">
    <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-2.5 lg:px-8">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[11px] text-zinc-500 sm:text-[12px]">
        <a
          href="https://abhijithshetty.vercel.app/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Made by Abhijith — visit portfolio"
          className="group inline-flex items-center gap-2 transition-colors duration-200 hover:text-white focus-ring"
        >
          <img
            src="/A.png"
            alt=""
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 object-contain opacity-60 transition-opacity duration-200 group-hover:opacity-100"
          />
          <span>
            Made by{" "}
            <span className="font-medium text-zinc-300 underline decoration-white/20 underline-offset-[3px] transition-colors duration-200 group-hover:text-white group-hover:decoration-white/60">
              Abhijith
            </span>
          </span>
        </a>
        <span aria-hidden="true" className="text-zinc-600">
          ·
        </span>
        <a
          href="https://www.themoviedb.org/"
          target="_blank"
          rel="noopener noreferrer"
          className={footerLink}
        >
          Using data from TMDB
        </a>
      </div>

      <p className="text-[10px] tracking-[0.16em] text-zinc-600/80 sm:text-[11px]">
        © {new Date().getFullYear()} CINESCAPE
      </p>
    </div>
  </footer>
);

export default License;
