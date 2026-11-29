"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, LogIn, LogOut, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/primitives";
import {
  changePassword,
  CommunityApiError,
  deleteAccount,
  fetchAccount,
  fetchConfig,
  signIn,
  signOut,
  signUp,
} from "@/lib/community/client";
import { cn } from "@/lib/utils";

function messageOf(error: unknown, fallback: string): string {
  return error instanceof CommunityApiError ? error.message : fallback;
}

/** Everything on screen depends on who you are (your votes, your posts), so refetch it all. */
function useRefreshCommunity() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("community") });
}

function Labelled({ label, htmlFor, children, hint }: { label: string; htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block font-mono text-[9px] uppercase tracking-[0.08em] text-faint">{label}</label>
      {children}
      {hint ? <p className="text-[10px] text-faint">{hint}</p> : null}
    </div>
  );
}

function SignInForm({ onDone }: { onDone: () => void }) {
  const id = useId();
  const refresh = useRefreshCommunity();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const config = useQuery({ queryKey: ["community-config"], queryFn: fetchConfig, staleTime: 5 * 60_000, retry: false });
  const minAge = config.data?.minAge ?? 16;
  const submit = useMutation({
    mutationFn: () => (mode === "in" ? signIn(username, password) : signUp(username, password)),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
    onError: (err) => setError(messageOf(err, "That did not work. Please try again.")),
  });

  return (
    <form
      className="space-y-3 p-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        if (!submit.isPending) submit.mutate();
      }}
    >
      <div className="flex gap-1" role="tablist" aria-label="Sign in or create an account">
        {(["in", "up"] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => {
              setMode(value);
              setError(null);
            }}
            className={cn(
              "h-7 rounded border px-3 text-[11px] focus-visible:outline-2 focus-visible:outline-info",
              mode === value ? "border-info/50 bg-info/10 text-info" : "border-line text-muted hover:text-ink",
            )}
          >
            {value === "in" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>
      <Labelled label="Username" htmlFor={`${id}-user`} hint={mode === "up" ? "3 to 20 letters, numbers or underscores. This is shown publicly." : undefined}>
        <Input id={`${id}-user`} value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" autoCapitalize="none" maxLength={40} required />
      </Labelled>
      <Labelled label="Password" htmlFor={`${id}-pass`} hint={mode === "up" ? "At least 10 characters." : undefined}>
        <Input
          id={`${id}-pass`}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete={mode === "in" ? "current-password" : "new-password"}
          maxLength={128}
          required
        />
      </Labelled>
      {mode === "up" ? (
        <p className="rounded border border-warning/35 bg-warning/10 px-2.5 py-2 text-[10.5px] leading-relaxed text-warning">
          There is no email on file, so a forgotten password <strong>cannot be reset</strong>. Write it down somewhere safe.
          Your posts and votes from this browser move onto the account, and you can sign in on other devices to keep them.
        </p>
      ) : null}
      {mode === "up" ? (
        <label className="flex cursor-pointer items-start gap-2 text-[11px] leading-relaxed text-muted">
          <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} className="mt-0.5 size-3.5 accent-[var(--color-info,#38bdf8)]" />
          <span>
            I am at least {minAge} years old and I agree to the{" "}
            <Link href="/terms" target="_blank" className="underline">Terms of use</Link>,{" "}
            <Link href="/community-rules" target="_blank" className="underline">Community rules</Link> and{" "}
            <Link href="/privacy" target="_blank" className="underline">Privacy</Link> page.
          </span>
        </label>
      ) : null}
      {error ? <p role="alert" className="text-[11px] text-critical">{error}</p> : null}
      <Button type="submit" variant="primary" className="w-full" disabled={submit.isPending || !username.trim() || !password || (mode === "up" && !agreed)}>
        {submit.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <LogIn aria-hidden />}
        {mode === "in" ? "Sign in" : "Create account"}
      </Button>
    </form>
  );
}

function AccountSettings({ username, onDone }: { username: string; onDone: () => void }) {
  const id = useId();
  const refresh = useRefreshCommunity();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changeMessage, setChangeMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const change = useMutation({
    mutationFn: () => changePassword(current, next),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setChangeMessage({ ok: true, text: "Password changed. Your other devices were signed out." });
    },
    onError: (err) => setChangeMessage({ ok: false, text: messageOf(err, "The password could not be changed.") }),
  });
  const remove = useMutation({
    mutationFn: () => deleteAccount(confirmPassword),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
    onError: (err) => setDeleteError(messageOf(err, "The account could not be deleted.")),
  });

  return (
    <div className="space-y-5 p-4">
      <form
        className="space-y-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setChangeMessage(null);
          if (!change.isPending) change.mutate();
        }}
      >
        <h3 className="flex items-center gap-1.5 text-[12px] font-medium text-ink"><KeyRound className="size-3.5" aria-hidden /> Change password</h3>
        <Labelled label="Current password" htmlFor={`${id}-cur`}>
          <Input id={`${id}-cur`} type="password" value={current} onChange={(event) => setCurrent(event.target.value)} autoComplete="current-password" maxLength={128} />
        </Labelled>
        <Labelled label="New password" htmlFor={`${id}-new`} hint="At least 10 characters.">
          <Input id={`${id}-new`} type="password" value={next} onChange={(event) => setNext(event.target.value)} autoComplete="new-password" maxLength={128} />
        </Labelled>
        {changeMessage ? (
          <p role={changeMessage.ok ? "status" : "alert"} className={cn("text-[11px]", changeMessage.ok ? "text-positive" : "text-critical")}>{changeMessage.text}</p>
        ) : null}
        <Button type="submit" variant="secondary" size="sm" disabled={change.isPending || !current || !next}>Change password</Button>
      </form>

      <form
        className="space-y-2 border-t border-line pt-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setDeleteError(null);
          if (!remove.isPending && window.confirm(`Delete the account ${username}? This cannot be undone.`)) remove.mutate();
        }}
      >
        <h3 className="text-[12px] font-medium text-critical">Delete account</h3>
        <p className="text-[10.5px] leading-relaxed text-muted">
          Deletes the account, its notices and notification devices. Your posts stay up, but show as “Anonymous” and are
          no longer linked to anyone. Delete posts you want gone before you delete the account.
        </p>
        <Labelled label="Password" htmlFor={`${id}-del`}>
          <Input id={`${id}-del`} type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="current-password" maxLength={128} />
        </Labelled>
        {deleteError ? <p role="alert" className="text-[11px] text-critical">{deleteError}</p> : null}
        <Button type="submit" variant="danger" size="sm" disabled={remove.isPending || !confirmPassword}>Delete my account</Button>
      </form>
    </div>
  );
}

export function AccountMenu() {
  const refresh = useRefreshCommunity();
  const [open, setOpen] = useState(false);
  const account = useQuery({ queryKey: ["community-account"], queryFn: fetchAccount, staleTime: 60_000, retry: false });
  const out = useMutation({ mutationFn: signOut, onSuccess: () => void refresh() });

  // Not shown at all where the forum is unavailable, so there is never a dead control.
  if (account.isError) return null;
  const username = account.data?.username;

  return (
    <>
      {username ? (
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-label={`Account settings for ${username}`}>
            <UserRound aria-hidden /> <span className="max-w-24 truncate">{username}</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => out.mutate()} disabled={out.isPending} aria-label="Sign out">
            <LogOut aria-hidden />
          </Button>
        </div>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} disabled={account.isPending}>
          <LogIn aria-hidden /> Sign in
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <div className="border-b border-line bg-panel-2/40 px-4 py-3">
            <DialogTitle className="text-[15px]">{username ? "Your account" : "Sign in"}</DialogTitle>
            <DialogDescription className="mt-1 text-[10.5px]">
              {username
                ? `Signed in as ${username}.`
                : "Optional. You can post, vote and comment without an account. Signing in keeps your posts, votes and replies on every device."}
            </DialogDescription>
          </div>
          {username ? <AccountSettings username={username} onDone={() => setOpen(false)} /> : <SignInForm onDone={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
