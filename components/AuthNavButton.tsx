"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogIn, LogOut } from "lucide-react";

export default function AuthNavButton() {
  const pathname = usePathname();
  const router = useRouter();
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setUsername(data.authenticated ? data.username : null);
      })
      .catch(() => {
        if (active) setUsername(null);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUsername(null);
    router.push("/login");
    router.refresh();
  };

  if (username) {
    return (
      <button
        type="button"
        onClick={handleLogout}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#E0F2FE] hover:bg-rose-50 text-[#0C1A2A] hover:text-rose-700 border border-[#BAE6FD] hover:border-rose-300 transition"
        title={`Signed in as ${username}`}
      >
        <LogOut className="w-3.5 h-3.5 text-[#0284C7]" />
        <span>Logout ({username})</span>
      </button>
    );
  }

  return (
    <Link
      href="/login"
      className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0284C7] hover:bg-[#0369A1] text-white shadow-sm transition"
    >
      <LogIn className="w-3.5 h-3.5" />
      <span>Sign In</span>
    </Link>
  );
}
