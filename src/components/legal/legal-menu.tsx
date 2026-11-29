"use client";

import Link from "next/link";
import { useState } from "react";
import { Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LEGAL_LINKS } from "@/components/legal/legal-links";

/** Always-visible way to reach the terms, privacy page, community rules and problem reports. */
export function LegalMenu() {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="iconSm" aria-label="Terms, privacy, community rules and report a problem" title="Terms, privacy and rules">
          <Scale aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-1" align="end">
        <nav aria-label="Legal and safety" className="flex flex-col">
          {LEGAL_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setOpen(false)}
              className="rounded px-2.5 py-2 text-[12px] text-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-info"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </PopoverContent>
    </Popover>
  );
}
