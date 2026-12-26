"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Command } from "cmdk";
import {
  Sun,
  Moon,
  WifiOff,
  RotateCcw,
  Search,
  Radio,
  Map as MapIcon,
  Camera,
  Hospital,
  QrCode,
  Activity,
  AlertTriangle,
  XCircle,
  Users,
  UserPlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSanjay } from "@/lib/sanjay-store";

const NAV_ITEMS = [
  { href: "/", label: "Command", short: "Map", icon: MapIcon },
  { href: "/field", label: "Capture", short: "Capture", icon: Camera },
  { href: "/hospital", label: "Hospital ER", short: "ER", icon: Hospital },
  { href: "/family", label: "Family", short: "Family", icon: Users },
  { href: "/tag", label: "Tags", short: "Tags", icon: QrCode },
  { href: "/health", label: "Health", short: "Health", icon: Activity },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    activeCase,
    darkMode,
    setDarkMode,
    simulateOffline,
    setSimulateOffline,
    offlineQueue,
    flushOfflineQueue,
    triggerDeterioration,
    hospitalDecline,
    createNewCase,
    resetDemo,
  } = useSanjay();
  const [cmdOpen, setCmdOpen] = useState(false);

  const isMapHome = pathname === "/" || pathname === "/command";

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCmdOpen((open) => !open);
      }
      if (e.key === "Escape") setCmdOpen(false);
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  return (
    <div
      className={cn(
        "min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] relative",
        !isMapHome && "ambient-grid"
      )}
    >
      {/* Floating Centered Spatial Top Bar */}
      <header
        className={cn(
          "no-print z-40 px-4 pt-3 pb-2 flex items-center justify-center pointer-events-none",
          isMapHome ? "fixed top-0 inset-x-0" : "sticky top-0"
        )}
      >
        <div className="glass-sheet pointer-events-auto h-11 w-full max-w-[920px] rounded-full px-2.5 flex items-center justify-between gap-2">
          {/* Brand dot pulses ONLY during unacknowledged critical deterioration */}
          <Link href="/" className="flex items-center gap-2 pl-2 pr-1 shrink-0 rounded-full">
            <span className="relative flex h-2 w-2">
              {activeCase.requiresFreshAck && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#ef4444] opacity-80" />
              )}
              <span
                className={cn(
                  "relative inline-flex rounded-full h-2 w-2",
                  activeCase.requiresFreshAck ? "bg-[#ef4444]" : "bg-[var(--text-primary)]"
                )}
              />
            </span>
            <span className="text-xs font-bold tracking-[0.14em] uppercase">SANJAY</span>
          </Link>

          <nav className="hidden sm:flex items-center gap-0.5 text-xs font-medium isolate">
            {NAV_ITEMS.map(({ href, label }) => {
              const active =
                pathname === href || (href === "/" && pathname === "/command");
              return (
                <Link
                  key={href}
                  href={href}
                  className={cn(
                    "relative rounded-full px-3 py-1.5 transition-colors duration-150 whitespace-nowrap active:scale-[0.97]",
                    active
                      ? "text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="sanjay-top-nav-pill"
                      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                      className="absolute inset-0 rounded-full bg-[var(--bg-subtle)] -z-10"
                    />
                  )}
                  {label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-0.5 shrink-0">
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={flushOfflineQueue}
                className="rounded-full bg-[var(--triage-amber-soft)] px-2.5 py-1 text-[10px] font-semibold text-[var(--triage-amber)] active:scale-[0.97] cursor-pointer"
              >
                {offlineQueue.length} queued
              </button>
            )}

            <button
              type="button"
              onClick={() => setSimulateOffline(!simulateOffline)}
              aria-label="Toggle offline mode"
              title="Toggle offline simulation"
              className={cn(
                "h-8 rounded-full px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer",
                simulateOffline
                  ? "bg-[var(--triage-amber-soft)] text-[var(--triage-amber)]"
                  : "text-[var(--triage-green)] hover:bg-[var(--bg-subtle)]"
              )}
            >
              {simulateOffline ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Offline</span>
                </>
              ) : (
                <>
                  <Radio className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Live</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Open command palette (Ctrl+K)"
              title="Actions & jump (Ctrl+K)"
              className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              aria-label="Toggle theme"
              className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96] cursor-pointer"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={resetDemo}
              aria-label="Reset demo scenario"
              title="Reset demo"
              className="h-8 w-8 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] active:scale-[0.96] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col min-h-0">{children}</main>

      {/* Mobile bottom pill nav with real icons, spring layoutId & safe-area inset */}
      <nav
        className="no-print sm:hidden fixed inset-x-2 z-40 glass-sheet rounded-2xl grid grid-cols-6 p-1 isolate"
        style={{ bottom: "max(10px, env(safe-area-inset-bottom))" }}
      >
        {NAV_ITEMS.map(({ href, short, icon: Icon }) => {
          const active = pathname === href || (href === "/" && pathname === "/command");
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors active:scale-[0.96]",
                active
                  ? "text-[var(--text-primary)] font-semibold"
                  : "text-[var(--text-muted)]"
              )}
            >
              {active && (
                <motion.span
                  layoutId="sanjay-mobile-nav-pill"
                  transition={{ type: "spring", stiffness: 500, damping: 38 }}
                  className="absolute inset-0 rounded-xl bg-[var(--bg-subtle-hover)] -z-10"
                />
              )}
              <Icon className="h-4 w-4" />
              {short}
            </Link>
          );
        })}
      </nav>

      {/* Instant Raycast-style Command Palette with REAL actions */}
      {cmdOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="SANJAY Command Palette"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-[2px] pt-24 px-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="surface-panel w-full max-w-md rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <Command label="SANJAY Command Palette">
              <Command.Input
                autoFocus
                placeholder="Jump to view or run dispatch action…"
                className="w-full border-b border-[var(--border-hairline)] bg-transparent px-4 py-3 text-sm outline-none placeholder:text-[var(--text-muted)]"
              />
              <Command.List className="max-h-80 overflow-y-auto p-2 text-xs">
                <Command.Empty className="py-6 text-center text-[var(--text-muted)]">
                  No matching commands.
                </Command.Empty>
                <Command.Group heading="Views" className="text-[10px] font-mono-nums uppercase text-[var(--text-muted)] px-2 py-1">
                  {NAV_ITEMS.map((item) => (
                    <Command.Item
                      key={item.href}
                      onSelect={() => {
                        router.push(item.href);
                        setCmdOpen(false);
                      }}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                    >
                      <item.icon className="h-4 w-4 text-[var(--text-muted)]" />
                      {item.label}
                    </Command.Item>
                  ))}
                </Command.Group>
                <Command.Group heading="Dispatch & Simulation Actions" className="text-[10px] font-mono-nums uppercase text-[var(--text-muted)] px-2 py-1 mt-1">
                  <Command.Item
                    onSelect={() => {
                      createNewCase();
                      setCmdOpen(false);
                      router.push("/field");
                    }}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer data-[selected=true]:bg-[var(--bg-subtle)]"
                  >
                    <UserPlus className="h-3.5 w-3.5 text-[var(--accent-ops)]" />
                    Add New Person / Tag to Map
                  </Command.Item>
                  <Command.Item
                    onSelect={() => {
                      hospitalDecline("hosp-metro", "ICU Full / Diverting");
                      setCmdOpen(false);
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--triage-red)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                  >
                    <XCircle className="h-4 w-4" />
                    Simulate Madhuraj Decline
                  </Command.Item>
                  <Command.Item
                    onSelect={() => {
                      triggerDeterioration(
                        "Repeated vomiting reported in transit",
                        "Escalated via Command Palette — fresh ER acknowledgement required.",
                        "VOICE_RESPONDER"
                      );
                      setCmdOpen(false);
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--triage-amber)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Trigger Deterioration Alert (Vomiting)
                  </Command.Item>
                  <Command.Item
                    onSelect={() => {
                      setSimulateOffline(!simulateOffline);
                      setCmdOpen(false);
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                  >
                    <WifiOff className="h-4 w-4 text-[var(--text-muted)]" />
                    Toggle Offline Mode
                  </Command.Item>
                  <Command.Item
                    onSelect={() => {
                      setDarkMode(!darkMode);
                      setCmdOpen(false);
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                  >
                    {darkMode ? <Sun className="h-4 w-4 text-[var(--text-muted)]" /> : <Moon className="h-4 w-4 text-[var(--text-muted)]" />}
                    Switch to {darkMode ? "Light" : "Dark"} Theme
                  </Command.Item>
                  <Command.Item
                    onSelect={() => {
                      resetDemo();
                      setCmdOpen(false);
                    }}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                  >
                    <RotateCcw className="h-4 w-4 text-[var(--text-muted)]" />
                    Reset Demo State
                  </Command.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </div>
        </div>
      )}
    </div>
  );
}
