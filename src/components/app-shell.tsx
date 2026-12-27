"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "motion/react";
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
  AlertTriangle,
  XCircle,
  Users,
  UserPlus,
  Play,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSanjay } from "@/lib/sanjay-store";
import { promptForPasscode } from "@/lib/demo-passcode-client";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const NAV_ITEMS = [
  { href: "/", label: "Live Map", short: "Map", icon: MapIcon },
  { href: "/field", label: "Add Patient", short: "Intake", icon: Camera },
  { href: "/hospital", label: "Hospitals", short: "Hospital", icon: Hospital },
  { href: "/family", label: "Find Family", short: "Family", icon: Users },
  { href: "/tag", label: "QR Wristbands", short: "QR Tags", icon: QrCode },
];

const DEMO_STEPS = [
  {
    step: 1,
    title: "Capture",
    href: "/field",
    note: "Intake SJ-042 injuries by photo, voice, or body map.",
  },
  {
    step: 2,
    title: "Reroute",
    href: "/",
    note: "Decline Madhuraj (ICU full) and watch live rerouting to LLR.",
  },
  {
    step: 3,
    title: "Deterioration v2",
    href: "/field",
    note: "Say “दो बार उल्टी हुई है” to escalate Alert v2 with undo.",
  },
  {
    step: 4,
    title: "QR Gate",
    href: "/hospital",
    note: "Acknowledge Alert v2 and verify arrival with QR scan.",
  },
  {
    step: 5,
    title: "Family Search",
    href: "/family",
    note: "Run a privacy-safe family reunification lookup.",
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    activeCase,
    darkMode,
    setDarkMode,
    isOnline = true,
    simulateOffline,
    setSimulateOffline,
    offlineQueue,
    flushOfflineQueue,
    triggerDeterioration,
    hospitalDecline,
    createNewCase,
    resetDemo,
  } = useSanjay();
  const isOffline = !isOnline || simulateOffline;
  const [cmdOpen, setCmdOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [demoStepIdx, setDemoStepIdx] = useState(0);

  const isMapHome = pathname === "/" || pathname === "/command";

  const handleResetDemo = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      !window.confirm("Reset demo back to SJ-042, SJ-019, SJ-043?")
    ) {
      return;
    }
    resetDemo();
    setCmdOpen(false);
  }, [resetDemo]);

  const goToDemoStep = useCallback(
    (idx: number) => {
      const bounded = Math.max(0, Math.min(DEMO_STEPS.length - 1, idx));
      setDemoStepIdx(bounded);
      router.push(DEMO_STEPS[bounded].href);
    },
    [router]
  );

  const openGuidedDemo = useCallback(() => {
    setCmdOpen(false);
    setDemoOpen(true);
    goToDemoStep(0);
  }, [goToDemoStep]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCmdOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);

  const currentStep = DEMO_STEPS[demoStepIdx];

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
        <div className="glass-sheet pointer-events-auto h-11 w-full max-w-[960px] rounded-full px-2.5 flex items-center justify-between gap-2">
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

          <nav aria-label="Main navigation" className="hidden sm:flex items-center gap-0.5 text-xs font-medium isolate">
            {NAV_ITEMS.map(({ href, label }) => {
              const active =
                pathname === href || (href === "/" && pathname === "/command");
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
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
              onClick={() => (demoOpen ? setDemoOpen(false) : openGuidedDemo())}
              aria-label="Open guided walkthrough"
              title="Guided 5-step walkthrough"
              className={cn(
                "h-8 rounded-full px-2.5 inline-flex items-center gap-1 text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer",
                demoOpen
                  ? "bg-[var(--accent-ops-soft)] text-[var(--accent-ops)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              <Play className="h-3 w-3" />
              <span className="hidden lg:inline whitespace-nowrap">Tour</span>
            </button>

            <button
              type="button"
              onClick={() => setSimulateOffline(!simulateOffline)}
              aria-label={isOffline ? "Offline mode active" : "Online with simulated hospital and traffic feeds — toggle offline simulation"}
              title={
                !isOnline
                  ? "No network connection detected — updates queue locally"
                  : simulateOffline
                  ? "Offline simulation active — click to resume online"
                  : "Hospital beds & traffic are simulated — click to test offline mode"
              }
              className={cn(
                "h-8 rounded-full px-2.5 inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors active:scale-[0.97] cursor-pointer",
                isOffline
                  ? "bg-[var(--triage-amber-soft)] text-[var(--triage-amber)]"
                  : "text-[var(--triage-green)] hover:bg-[var(--bg-subtle)]"
              )}
            >
              {isOffline ? (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Offline</span>
                </>
              ) : (
                <>
                  <Radio className="h-3.5 w-3.5" />
                  <span className="hidden md:inline whitespace-nowrap">Simulated</span>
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
              onClick={promptForPasscode}
              aria-label="Staff passcode"
              title="Staff passcode"
              className="h-8 px-2 rounded-full text-xs text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              Staff
            </button>

            <button
              type="button"
              onClick={handleResetDemo}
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

      {/* Compact Floating 5-Step Guided Walkthrough Stepper */}
      <AnimatePresence>
        {demoOpen && (
          <motion.aside
            aria-label="Guided walkthrough"
            initial={{ opacity: 0, transform: "translateY(12px) scale(0.97)" }}
            animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
            exit={{ opacity: 0, transform: "translateY(8px) scale(0.97)" }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="no-print fixed top-[60px] left-1/2 -translate-x-1/2 z-50 w-[min(680px,calc(100vw-24px))] rounded-2xl bg-[var(--bg-surface-elevated)]/95 backdrop-blur-xl border border-[var(--border-strong)] shadow-[var(--shadow-panel)] px-3.5 py-2.5"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5">
                <Play className="h-3 w-3 text-[var(--accent-ops)]" />
                <span className="font-mono-nums text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Walkthrough · {currentStep.step}/{DEMO_STEPS.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDemoOpen(false)}
                aria-label="Close guided demo"
                className="h-5 w-5 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            <div className="flex items-center gap-1 mb-2.5">
              {DEMO_STEPS.map((s, i) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => goToDemoStep(i)}
                  title={`${s.step}. ${s.title}`}
                  aria-label={`Step ${s.step}: ${s.title}`}
                  className={cn(
                    "h-1.5 flex-1 rounded-full transition-colors cursor-pointer",
                    i === demoStepIdx
                      ? "bg-[var(--accent-ops)]"
                      : i < demoStepIdx
                      ? "bg-[var(--triage-green)]"
                      : "bg-[var(--bg-subtle-hover)]"
                  )}
                />
              ))}
            </div>

            <div className="space-y-0.5 mb-3">
              <div className="text-xs font-semibold text-[var(--text-primary)]">
                {currentStep.step}. {currentStep.title}
              </div>
              <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                {currentStep.note}
              </p>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => goToDemoStep(demoStepIdx - 1)}
                disabled={demoStepIdx === 0}
                className="h-7 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-medium border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-3 w-3" />
                Prev
              </button>
              <Link
                href={currentStep.href}
                className="text-[10px] font-mono-nums text-[var(--accent-ops)] hover:underline"
              >
                Open {currentStep.href}
              </Link>
              <button
                type="button"
                onClick={() =>
                  demoStepIdx < DEMO_STEPS.length - 1
                    ? goToDemoStep(demoStepIdx + 1)
                    : setDemoOpen(false)
                }
                className="h-7 px-2.5 rounded-lg inline-flex items-center gap-1 text-[11px] font-semibold bg-[var(--text-primary)] text-[var(--bg-canvas)] hover:opacity-90 cursor-pointer"
              >
                {demoStepIdx < DEMO_STEPS.length - 1 ? "Next" : "Done"}
                {demoStepIdx < DEMO_STEPS.length - 1 && <ChevronRight className="h-3 w-3" />}
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Mobile bottom pill nav with real icons, spring layoutId & safe-area inset */}
      <nav
        aria-label="Mobile navigation"
        className="no-print sm:hidden fixed inset-x-2 z-40 rounded-2xl grid grid-cols-5 p-1 isolate bg-[var(--bg-surface-elevated)]/95 backdrop-blur-xl border border-[var(--border-strong)] shadow-[var(--shadow-panel)]"
        style={{ bottom: "max(10px, env(safe-area-inset-bottom))" }}
      >
        {NAV_ITEMS.map(({ href, short, icon: Icon }) => {
          const active = pathname === href || (href === "/" && pathname === "/command");
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors active:scale-[0.96]",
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

      {/* Accessible Radix-Dialog Command Palette (focus trap, Escape, restore focus) */}
      <Dialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <DialogContent className="surface-panel w-full max-w-md rounded-2xl p-0 overflow-hidden top-[18%] translate-y-0 border-[var(--border-strong)]">
          <DialogTitle className="sr-only">SANJAY Command Palette</DialogTitle>
          <DialogDescription className="sr-only">
            Jump to a view or run dispatch simulation actions
          </DialogDescription>
          <Command label="SANJAY Command Palette">
            <Command.Input
              autoFocus
              placeholder="Jump to view or run dispatch action…"
              className="w-full border-b border-[var(--border-hairline)] bg-transparent pl-4 pr-10 py-3 text-sm outline-none placeholder:text-[var(--text-muted)]"
            />
            <Command.List className="max-h-80 overflow-y-auto p-2 text-xs">
              <Command.Empty className="py-6 text-center text-[var(--text-muted)]">
                No matching commands.
              </Command.Empty>
              <Command.Group
                heading="Views"
                className="text-[10px] font-mono-nums uppercase text-[var(--text-muted)] px-2 py-1"
              >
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
              <Command.Group
                heading="Dispatch & Simulation Actions"
                className="text-[10px] font-mono-nums uppercase text-[var(--text-muted)] px-2 py-1 mt-1"
              >
                <Command.Item
                  onSelect={openGuidedDemo}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--accent-ops)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                >
                  <Play className="h-4 w-4" />
                  Start 60s Guided Demo (5 steps)
                </Command.Item>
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
                  {darkMode ? (
                    <Sun className="h-4 w-4 text-[var(--text-muted)]" />
                  ) : (
                    <Moon className="h-4 w-4 text-[var(--text-muted)]" />
                  )}
                  Switch to {darkMode ? "Light" : "Dark"} Theme
                </Command.Item>
                <Command.Item
                  onSelect={handleResetDemo}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] cursor-pointer aria-selected:bg-[var(--bg-subtle)]"
                >
                  <RotateCcw className="h-4 w-4 text-[var(--text-muted)]" />
                  Reset Demo State
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}
