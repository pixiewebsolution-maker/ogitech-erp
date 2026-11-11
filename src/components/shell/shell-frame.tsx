"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CalendarCheck, ChevronsUpDown, Home, KeyRound, LayoutDashboard, LogOut, Map, Menu, Receipt, ScrollText, ShieldCheck,
  UserCog, Users, X, FileText, Building2, FileSignature, FolderKanban, CreditCard, Wallet, Settings, Wrench, UsersRound, ClipboardCheck, ListChecks, FileCheck2, type LucideIcon,
} from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/components/ui/primitives";

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard, map: Map, audit: ScrollText, security: ShieldCheck, home: Home, receipt: Receipt,
  users: Users, calendar: CalendarCheck, roles: KeyRound, accounts: UserCog, rfq: FileText, clients: Building2, settings: Settings, quote: FileSignature, projects: FolderKanban, invoices: CreditCard, payments: Wallet, equipment: Wrench, crews: UsersRound, tasks: ClipboardCheck, checklists: ListChecks, reports: FileCheck2,
};

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; exact?: boolean };
export type ShellUser = { name: string; email: string; roles: string[] };
export type RegionLink = { code: string; name: string };

function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open, close, ref]);
}

export function SignOutButton({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await authClient.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      {children}
    </button>
  );
}

export function UserMenu({ user, onDark }: { user: ShellUser; onDark?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <div ref={ref} className="relative">
      <button
        type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen((v) => !v)}
        className={cn("flex h-10 items-center gap-2.5 rounded-control pl-1 pr-2.5", onDark ? "hover:bg-rail-raised" : "hover:bg-sunken")}
      >
        <span className={cn("grid size-8 place-items-center rounded-full font-display text-[13px] font-semibold tracking-wide",
          onDark ? "bg-amber text-amber-ink" : "bg-rail text-rail-ink")}>
          {initials || "?"}
        </span>
        {!onDark && (
          <span className="hidden text-left sm:block">
            <span className="block text-sm font-semibold leading-tight text-ink">{user.name}</span>
            <span className="block text-xs leading-tight text-ink-3">{user.roles.join(" · ")}</span>
          </span>
        )}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1.5 w-64 rounded-panel border border-line bg-surface p-1.5 shadow-pop">
          <div className="border-b border-line px-3 pb-2.5 pt-2">
            <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[13px] text-ink-3">{user.email}</p>
          </div>
          <Link role="menuitem" href="/account/security" onClick={() => setOpen(false)}
            className="mt-1 flex h-10 items-center gap-2.5 rounded-control px-3 text-sm text-ink hover:bg-sunken">
            <ShieldCheck size={17} aria-hidden /> Account security
          </Link>
          <SignOutButton className="flex h-10 w-full items-center gap-2.5 rounded-control px-3 text-sm text-ink hover:bg-sunken">
            <LogOut size={17} aria-hidden /> Sign out
          </SignOutButton>
        </div>
      )}
    </div>
  );
}

function RegionSwitcher({ regions, current }: { regions: RegionLink[]; current: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const active = regions.find((r) => r.code === current);
  return (
    <div ref={ref} className="relative">
      <button
        type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="flex h-9 items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-sunken"
      >
        <span className="max-w-[10rem] truncate">{active ? active.name : "All regions"}</span>
        <ChevronsUpDown size={15} aria-hidden className="text-ink-3" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 z-40 mt-1.5 w-60 rounded-panel border border-line bg-surface p-1.5 shadow-pop">
          <Link role="menuitem" href="/admin" onClick={() => setOpen(false)}
            className={cn("flex h-10 items-center justify-between rounded-control px-3 text-sm hover:bg-sunken", !active && "font-semibold")}>
            All regions <span className="text-xs text-ink-3">Overview</span>
          </Link>
          <div className="my-1 border-t border-line" />
          {regions.map((r) => (
            <Link role="menuitem" key={r.code} href={`/r/${r.code}`} onClick={() => setOpen(false)}
              className={cn("flex h-10 items-center justify-between rounded-control px-3 text-sm hover:bg-sunken", r.code === current && "font-semibold")}>
              {r.name} <span className="code text-xs text-ink-3">{r.code}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function NavList({ nav, onNavigate }: { nav: NavItem[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="flex flex-col gap-0.5 px-3">
      {nav.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-control px-3 text-sm font-medium",
              active ? "bg-rail-raised text-white" : "text-rail-muted hover:bg-rail-raised/60 hover:text-rail-ink",
            )}>
            <Icon size={18} aria-hidden className={active ? "text-amber" : ""} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand({ area }: { area: string }) {
  return (
    <div className="px-6 pb-5 pt-6">
      <p className="font-display text-[22px] font-bold leading-none tracking-[0.08em] text-white">OAGI&nbsp;TECH</p>
      <p className="mt-1.5 text-xs font-medium tracking-wide text-rail-muted">ERP · {area}</p>
    </div>
  );
}

/** Desktop-first administration shell: steel rail + top bar; the rail becomes a drawer below lg. */
export function ShellFrame({ area, nav, user, regions, currentRegion, contextLabel, children }: {
  area: string; nav: NavItem[]; user: ShellUser; regions?: RegionLink[]; currentRegion?: string | null;
  contextLabel: string; children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();
  useEffect(() => setDrawer(false), [pathname]);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_minmax(0,1fr)] print:block">
      <aside className="hidden bg-rail lg:block print:hidden">
        <div className="sticky top-0 flex h-dvh flex-col">
          <Brand area={area} />
          <NavList nav={nav} />
        </div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} />
          <aside className="relative h-full w-[272px] max-w-[85vw] bg-rail shadow-pop">
            <button aria-label="Close menu" onClick={() => setDrawer(false)}
              className="absolute right-3 top-4 grid size-9 place-items-center rounded-control text-rail-muted hover:bg-rail-raised">
              <X size={18} aria-hidden />
            </button>
            <Brand area={area} />
            <NavList nav={nav} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-sm sm:px-6 print:hidden">
          <button aria-label="Open menu" onClick={() => setDrawer(true)}
            className="grid size-9 place-items-center rounded-control hover:bg-sunken lg:hidden">
            <Menu size={20} aria-hidden />
          </button>
          {regions && regions.length > 0
            ? <RegionSwitcher regions={regions} current={currentRegion ?? null} />
            : <p className="truncate text-sm font-semibold text-ink">{contextLabel}</p>}
          <div className="ml-auto"><UserMenu user={user} /></div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

/** Mobile-first shell for field staff: slim header and a thumb-reach tab bar. */
export function EmployeeFrame({ user, nav, children }: { user: ShellUser; nav: NavItem[]; children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="mx-auto min-h-dvh max-w-[640px] pb-24">
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-rail px-4 text-rail-ink">
        <p className="font-display text-lg font-bold tracking-[0.08em] text-white">OAGI&nbsp;TECH</p>
        <UserMenu user={user} onDark />
      </header>
      <main className="px-4 py-5">{children}</main>
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface">
        <ul className="mx-auto flex max-w-[640px]">
          {nav.map((item) => {
            const Icon = ICONS[item.icon];
            const active = pathname === item.href;
            return (
              <li key={item.href} className="flex-1">
                <Link href={item.href} aria-current={active ? "page" : undefined}
                  className={cn("flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold",
                    active ? "text-steel" : "text-ink-3")}>
                  <Icon size={22} aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
