import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  Dumbbell,
  History,
  Home,
  ListChecks,
  Play,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn, formatTimerClock } from "@/lib/utils";
import { useActiveWorkout } from "./useAppData";
import * as React from "react";

const DESKTOP_NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/routines", label: "Routines", icon: ListChecks, end: false },
  { to: "/workout", label: "Workout", icon: Dumbbell, end: false },
  { to: "/history", label: "History", icon: History, end: false },
  { to: "/analytics", label: "Analytics", icon: BarChart3, end: false },
  { to: "/coach", label: "AI Coach", icon: Sparkles, end: false },
  { to: "/exercises", label: "Exercises", icon: BookOpen, end: false },
] as const;

const MOBILE_NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/routines", label: "Routines", icon: ListChecks, end: false },
  { to: "/workout", label: "Workout", icon: Dumbbell, end: false },
  { to: "/analytics", label: "Progress", icon: BarChart3, end: false },
  { to: "/exercises", label: "Exercises", icon: BookOpen, end: false },
] as const;

function ActiveWorkoutPill() {
  const active = useActiveWorkout();
  const location = useLocation();
  const [elapsed, setElapsed] = React.useState(0);

  React.useEffect(() => {
    if (!active) return;
    const tick = () => {
      const start = new Date(active.workout.startedAt).getTime();
      setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active || location.pathname === "/workout") return null;

  return (
    <Link
      to="/workout"
      className="fixed right-3 bottom-20 z-30 flex items-center gap-2.5 rounded-full bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-lg transition hover:bg-primary/90 lg:right-6 lg:bottom-6"
    >
      <Play className="h-3.5 w-3.5 fill-current" />
      <span className="max-w-[140px] truncate">{active.workout.name}</span>
      <span className="tabular-nums rounded-full bg-primary-foreground/20 px-2 py-0.5 text-xs">
        {formatTimerClock(elapsed)}
      </span>
    </Link>
  );
}

export function Layout() {
  const active = useActiveWorkout();

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:bg-card">
        <div className="flex items-center gap-2.5 border-b px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Dumbbell className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight">Overload Coach</div>
            <div className="text-[11px] text-muted-foreground">Local-first tracker</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary">
          {DESKTOP_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" />
                {label}
              </span>
              {to === "/workout" && active && (
                <span className="h-2 w-2 rounded-full bg-success" aria-label="Active workout" />
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t p-3 space-y-2">
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              )
            }
          >
            <Settings className="h-4 w-4" />
            Settings & Backup
          </NavLink>
          <p className="px-3 text-[11px] leading-snug text-muted-foreground">
            Exercise data by{" "}
            <a
              href="https://repdb.co"
              target="_blank"
              rel="noreferrer nofollow"
              className="underline hover:text-foreground"
            >
              RepDB (repdb.co)
            </a>
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Dumbbell className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold tracking-tight">Overload Coach</span>
          </Link>
          <div className="flex items-center gap-1">
            <NavLink
              to="/coach"
              className={({ isActive }) =>
                cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )
              }
              aria-label="Local AI Coach"
            >
              <Sparkles className="h-4.5 w-4.5" />
            </NavLink>
            <NavLink
              to="/settings"
              className={({ isActive }) =>
                cn(
                  "flex h-9 w-9 items-center justify-center rounded-lg transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )
              }
              aria-label="Settings"
            >
              <Settings className="h-4.5 w-4.5" />
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 pb-28 sm:px-6 lg:py-8 lg:pb-12">
          <Outlet />
          <footer className="mt-10 border-t pt-4 text-center text-[11px] text-muted-foreground lg:hidden">
            Stored locally in your browser · Exercise data by{" "}
            <a
              href="https://repdb.co"
              target="_blank"
              rel="noreferrer nofollow"
              className="underline hover:text-foreground"
            >
              RepDB (repdb.co)
            </a>
          </footer>
        </main>
      </div>

      <ActiveWorkoutPill />

      {/* Mobile Bottom Nav */}
      <nav
        className="fixed right-0 bottom-0 left-0 z-30 border-t bg-card/95 backdrop-blur safe-pb lg:hidden"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5">
          {MOBILE_NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  "relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors",
                  isActive ? "text-primary" : "text-muted-foreground"
                )
              }
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {to === "/workout" && active && (
                  <span
                    className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-success ring-2 ring-card"
                    aria-label="Active workout"
                  />
                )}
              </div>
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
