"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight, BadgeCheck, Bell, Building2, Calendar, ChevronDown, ClipboardList, CreditCard, FileText, FolderOpen, Headset, History, House,
  LogOut, Menu, Search, X, type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui/primitives";
import { SignOutButton } from "@/components/shell/shell-frame";

const ICONS: Record<string, LucideIcon> = {
  dashboard: House, rfq: FileText, quotation: FileText, project: FolderOpen, service: BadgeCheck, report: ClipboardList,
  invoice: CreditCard, history: History, company: Building2,
};

export type ClientNav = { href: string; label: string; icon: keyof typeof ICONS; badge?: number; badgeStyle?: "blue" | "white"; exact?: boolean };

function Logo() {
  return (
    <Link href="/client" aria-label="OAGITECH client portal home" className="block px-6 pb-3 pt-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo.png" alt="OAGITECH, Oil & Gas Inspection Technology" width={226} height={70} className="h-auto w-[205px]" />
    </Link>
  );
}

function Nav({ items, onNavigate }: { items: ClientNav[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="flex flex-col gap-1 px-4">
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link key={item.href} href={item.href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cn("flex h-12 items-center gap-3.5 rounded-xl px-3.5 text-[15px] font-medium transition-colors",
              active ? "bg-rail-raised text-white" : "text-rail-ink/90 hover:bg-rail-raised/50 hover:text-white")}>
            <Icon size={21} strokeWidth={1.7} aria-hidden />
            <span className="flex-1">{item.label}</span>
            {!!item.badge && (
              <span className={cn("grid size-[22px] place-items-center rounded-full text-xs font-bold",
                item.badgeStyle === "white" ? "bg-white text-rail" : "bg-[#3b6fe0] text-white")}>{item.badge}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function Support({ email, phone }: { email?: string; phone?: string }) {
  return (
    <div className="mx-4 mb-5 rounded-2xl border border-white/10 bg-[#15243a] p-4">
      <div className="flex items-center gap-3">
        <Headset size={26} strokeWidth={1.6} aria-hidden className="shrink-0 text-white" />
        <div className="leading-tight">
          <p className="font-semibold text-white">Need Support?</p>
          <p className="mt-0.5 text-[13px] text-rail-muted">Get in touch with our team</p>
        </div>
      </div>
      <a href={email ? `mailto:${email}` : phone ? `tel:${phone}` : "/client/profile"}
        className="mt-3.5 flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/20 text-sm font-semibold text-white hover:bg-white/10">
        Contact Us <ArrowUpRight size={15} aria-hidden />
      </a>
    </div>
  );
}

function Dropdown({ trigger, children, align = "right" }: { trigger: (open: boolean, toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger(open, () => setOpen((v) => !v))}
      {open && (
        <div role="menu" className={cn("absolute z-40 mt-2 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-pop", align === "right" ? "right-0" : "left-0")}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const menuItem = "flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm text-ink hover:bg-sunken";

/** The client portal frame, matching the supplied design: navy rail, search bar, calendar, bell, company chip, avatar. */
export function ClientShell({ nav, clientName, user, unread, support, children }: {
  nav: ClientNav[]; clientName: string; user: { name: string; email: string }; unread: number;
  support: { email?: string; phone?: string }; children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); searchRef.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const initials = user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

  // On desktop the whole portal is drawn at 80% (zoom), so more fits on screen; heights are divided by the same factor so the rail still spans the window.
  return (
    <div className="theme-client min-h-dvh lg:min-h-[calc(100dvh/0.8)] lg:grid lg:grid-cols-[268px_minmax(0,1fr)] lg:[zoom:0.8]">
      <aside className="hidden bg-rail lg:block">
        <div className="sticky top-0 flex h-dvh flex-col lg:h-[calc(100dvh/0.8)]">
          <Logo />
          <p className="px-7 pb-4 pt-5 text-[13px] font-medium uppercase tracking-wide text-rail-muted">Client Portal</p>
          <Nav items={nav} />
          <div className="mt-auto"><Support {...support} /></div>
        </div>
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="relative flex h-full w-[288px] max-w-[88vw] flex-col overflow-y-auto bg-rail shadow-pop">
            <button aria-label="Close menu" onClick={() => setDrawer(false)} className="absolute right-3 top-4 z-10 grid size-9 place-items-center rounded-xl text-rail-muted hover:bg-rail-raised"><X size={18} aria-hidden /></button>
            <Logo />
            <p className="px-7 pb-4 pt-3 text-[13px] font-medium uppercase tracking-wide text-rail-muted">Client Portal</p>
            <Nav items={nav} onNavigate={() => setDrawer(false)} />
            <div className="mt-auto pt-6"><Support {...support} /></div>
          </aside>
        </div>
      )}

      <div className="min-w-0 bg-ground">
        <header className="sticky top-0 z-30 flex h-20 items-center gap-3 border-b border-line bg-surface px-4 sm:px-8">
          <button aria-label="Open menu" onClick={() => setDrawer(true)} className="grid size-10 place-items-center rounded-xl hover:bg-sunken lg:hidden"><Menu size={22} aria-hidden /></button>
          <form action="/client/search" method="get" role="search" className="relative hidden max-w-[26rem] flex-1 sm:block">
            <Search size={18} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
            <input ref={searchRef} name="q" type="search" aria-label="Search" placeholder="Search RFQ, Project, Report..." autoComplete="off"
              className="h-11 w-full rounded-xl border border-line-strong bg-surface pl-11 pr-12 text-[15px] text-ink placeholder:text-ink-3 focus:border-steel focus:outline-2 focus:outline-steel/30" />
            <kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md border border-line-strong bg-sunken text-xs text-ink-3">/</kbd>
          </form>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link href="/client/search" aria-label="Search" className="grid size-10 place-items-center rounded-xl hover:bg-sunken sm:hidden"><Search size={20} aria-hidden /></Link>
            <Link href="/client/schedule" aria-label="Upcoming services" className="grid size-11 place-items-center rounded-xl text-ink hover:bg-sunken"><Calendar size={22} strokeWidth={1.6} aria-hidden /></Link>
            <Link href="/client/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} className="relative grid size-11 place-items-center rounded-xl text-ink hover:bg-sunken">
              <Bell size={22} strokeWidth={1.6} aria-hidden />
              {unread > 0 && <span className="absolute right-3 top-3 size-2.5 rounded-full bg-[#2f5be0] ring-2 ring-surface" />}
            </Link>
            <span aria-hidden className="mx-2 hidden h-8 w-px bg-line-strong md:block" />
            <div className="hidden md:block">
              <Dropdown trigger={(open, toggle) => (
                <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={toggle}
                  className="flex h-11 max-w-[18rem] items-center gap-2.5 rounded-xl border border-line-strong bg-surface px-3.5 text-[15px] font-medium text-ink hover:bg-sunken">
                  <Building2 size={19} strokeWidth={1.6} aria-hidden className="shrink-0" />
                  <span className="truncate">{clientName}</span>
                  <ChevronDown size={17} aria-hidden className="shrink-0 text-ink-2" />
                </button>)}>
                {(close) => (
                  <>
                    <p className="px-3 pb-1.5 pt-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Company</p>
                    <Link role="menuitem" href="/client/profile" onClick={close} className={menuItem}><Building2 size={17} aria-hidden /> {clientName}</Link>
                  </>
                )}
              </Dropdown>
            </div>
            <Dropdown trigger={(open, toggle) => (
              <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={toggle}
                className="grid size-11 place-items-center rounded-full bg-[#e8edf5] text-sm font-semibold text-ink-2 hover:bg-[#dde4ef]">{initials || "?"}</button>)}>
              {(close) => (
                <>
                  <div className="border-b border-line px-3 pb-2.5 pt-2"><p className="truncate text-sm font-semibold text-ink">{user.name}</p><p className="truncate text-[13px] text-ink-3">{user.email}</p></div>
                  <Link role="menuitem" href="/account/security" onClick={close} className={cn(menuItem, "mt-1")}>Account security</Link>
                  <SignOutButton className={menuItem}><LogOut size={17} aria-hidden /> Sign out</SignOutButton>
                </>
              )}
            </Dropdown>
          </div>
        </header>
        <main className="w-full px-4 py-6 sm:px-8 lg:px-10 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
