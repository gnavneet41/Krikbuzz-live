import Connection from "./components/Connection.jsx";
import LiveMatch from "./components/LiveMatch.jsx";

export default function App() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:py-20">

      {/* Application branding */}
      <header className="mb-10 text-2xl font-black italic tracking-tight">
        Krikbuzz{" "}
        <span className="text-emerald-300">
          Live
        </span>
      </header>

      {/* Hero section */}
      <section className="pitch relative isolate overflow-hidden rounded-3xl p-7 sm:p-14">

        <svg
          aria-hidden="true"
          viewBox="0 0 320 320"
          className="absolute -right-14 top-1/2 -z-10 w-72 -translate-y-1/2 opacity-25 sm:right-0 sm:w-96 sm:opacity-100"
        >
          <g transform="rotate(32 160 160)">
            <ellipse
              cx="160"
              cy="160"
              rx="125"
              ry="151"
              fill="none"
              stroke="#69c69c"
            />

            <rect
              x="97"
              y="52"
              width="126"
              height="216"
              rx="63"
              fill="none"
              stroke="#69c69c"
              strokeDasharray="4 5"
            />

            <path
              fill="#dbc586"
              d="M141 98h38v124h-38z"
            />

            <path
              stroke="white"
              d="M134 110h52m-52 100h52"
            />

            <circle
              cx="218"
              cy="84"
              r="22"
              fill="#fb554b"
            />

            <path
              d="M205 67q22 9 26 34"
              fill="none"
              stroke="white"
              strokeWidth="3"
              strokeDasharray="2 2"
            />
          </g>
        </svg>

        <p className="text-xs font-bold uppercase tracking-[.22em] text-emerald-300">
          Cricket
        </p>

        <h1 className="my-4 text-4xl font-bold tracking-tight sm:text-6xl">
          Match centre
        </h1>

        <p className="max-w-xs text-slate-200">
          Ball-by-ball updates from the demo match.
        </p>
      </section>

      {/* Live match scoreboard */}
      <LiveMatch />

      {/* Existing backend health component */}
      <Connection />

    </main>
  );
}