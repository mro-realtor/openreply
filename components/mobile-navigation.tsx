"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const tabs = [
  { label: "Home", href: "/dashboard", icon: "⌂" },
  { label: "Automation", href: "/automations", icon: "✳" },
  { label: "Inbox", href: "/inbox", icon: "▤" },
  { label: "Contacts", href: "/contacts", icon: "♙" },
] as const;

const moreLinks = [
  { label: "Campaigns", href: "/campaigns" },
  { label: "Sequences", href: "/sequences" },
  { label: "Messenger", href: "/messenger" },
  { label: "Account overview", href: "/overview" },
  { label: "Message logs", href: "/logs" },
  { label: "Diagnostics", href: "/diagnostics" },
  { label: "Settings", href: "/settings" },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function MobileNavigation() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = moreLinks.some((link) => isActive(pathname, link.href));

  return (
    <>
      {moreOpen && (
        <>
          <button
            type="button"
            aria-label="Close more navigation"
            className="fixed inset-0 z-40 bg-black/35 lg:hidden"
            onClick={() => setMoreOpen(false)}
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label="More navigation"
            className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 rounded-xl border border-border bg-background p-3 shadow-xl lg:hidden"
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <h2 className="text-sm font-semibold">More</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="rounded px-3 py-2 text-sm text-muted hover:bg-surface-hover"
              >
                Close
              </button>
            </div>
            <nav aria-label="More pages" className="grid grid-cols-2 gap-2">
              {moreLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={isActive(pathname, link.href) ? "page" : undefined}
                  className={`min-h-11 rounded-lg px-3 py-3 text-sm ${
                    isActive(pathname, link.href)
                      ? "bg-surface-hover font-medium text-foreground"
                      : "text-muted hover:bg-surface-hover hover:text-foreground"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </section>
        </>
      )}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {tabs.map((tab) => {
          const active = isActive(pathname, tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[10px] ${
                active ? "font-semibold text-accent" : "text-muted"
              }`}
            >
              <span aria-hidden="true" className="text-lg leading-5">
                {tab.icon}
              </span>
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          onClick={() => setMoreOpen((open) => !open)}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[10px] ${
            moreOpen || moreActive ? "font-semibold text-accent" : "text-muted"
          }`}
        >
          <span aria-hidden="true" className="text-lg leading-5">
            ⋯
          </span>
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
