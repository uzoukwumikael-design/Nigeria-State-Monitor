"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { ImagePlus, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/primitives";
import {
  CommunityApiError,
  createReport,
  fetchConfig,
  fetchLgas,
  rememberName,
  rememberedName,
  uploadPhoto,
} from "@/lib/community/client";
import { COMMUNITY_CATEGORIES, COMMUNITY_CATEGORY_LABELS } from "@/lib/community/types";
import { STATES } from "@/lib/geo/states";

const FIELD_LABEL = "block font-mono text-[9px] uppercase tracking-[0.08em] text-faint";
const SELECT_CLASS = "h-8 w-full text-[11px] normal-case tracking-normal";

function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className={FIELD_LABEL}>{label}</label>
      {children}
      {error ? (
        <p role="alert" className="text-[10.5px] text-critical">{error}</p>
      ) : hint ? (
        <p className="text-[10px] text-faint">{hint}</p>
      ) : null}
    </div>
  );
}

export function ReportFormDialog({
  open,
  onOpenChange,
  defaultStateId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultStateId?: string;
}) {
  const id = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState("security");
  const [stateId, setStateId] = useState(defaultStateId ?? "");
  const [lga, setLga] = useState("");
  const [place, setPlace] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [held, setHeld] = useState(false);
  const [postedWithProblem, setPostedWithProblem] = useState<{ id: string; message: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (open) setAuthorName((current) => current || rememberedName());
    else {
      setPostedWithProblem(null);
      setHeld(false);
    }
  }, [open]);

  useEffect(() => {
    if (defaultStateId && !stateId) setStateId(defaultStateId);
  }, [defaultStateId, stateId]);

  const lgas = useQuery({
    queryKey: ["community-lgas", stateId],
    queryFn: () => fetchLgas(stateId),
    enabled: open && stateId !== "",
    staleTime: 24 * 60 * 60 * 1000,
  });

  const config = useQuery({
    queryKey: ["community-config"],
    queryFn: fetchConfig,
    enabled: open,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const photosOn = config.data?.photos === true;
  const maxPhotos = config.data?.maxPhotos ?? 3;

  function firstError(field: string): string | undefined {
    return fieldErrors[field]?.[0];
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError(null);
    setFieldErrors({});
    try {
      const report = await createReport({
        title,
        body,
        category,
        stateId,
        lga: lga || undefined,
        place: place || undefined,
        occurredAt: occurredAt ? new Date(occurredAt).toISOString() : undefined,
        evidenceUrl: evidenceUrl || undefined,
        authorName: authorName || undefined,
        website,
      });
      rememberName(authorName.trim());
      void queryClient.invalidateQueries({ queryKey: ["community-reports"] });
      void queryClient.invalidateQueries({ queryKey: ["community-notices"] });
      if (report.status !== "published") {
        // Automatic screening held it: it is saved, but nobody can see it until a reviewer approves it.
        setTitle("");
        setBody("");
        setLga("");
        setPlace("");
        setOccurredAt("");
        setEvidenceUrl("");
        setFiles([]);
        setHeld(true);
        return;
      }
      const failures: string[] = [];
      for (const file of photosOn ? files.slice(0, maxPhotos) : []) {
        try {
          await uploadPhoto(report.id, file);
        } catch (error) {
          failures.push(error instanceof CommunityApiError ? error.message : "A photo could not be uploaded.");
        }
      }
      setFiles([]);
      if (failures.length > 0) {
        setPostedWithProblem({
          id: report.id,
          message: `Your report was posted, but ${failures.length === 1 ? "a photo" : `${failures.length} photos`} could not be added: ${failures[0]} You can add photos from the report page.`,
        });
        return;
      }
      setTitle("");
      setBody("");
      setLga("");
      setPlace("");
      setOccurredAt("");
      setEvidenceUrl("");
      onOpenChange(false);
      router.push(`/community/${report.id}`);
    } catch (error) {
      if (error instanceof CommunityApiError) {
        setFormError(error.message);
        setFieldErrors(error.details ?? {});
      } else {
        setFormError("Your report could not be sent. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" aria-describedby={`${id}-desc`}>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <div className="border-b border-line bg-panel-2/40 px-4 py-3">
            <DialogTitle className="text-[15px]">Report what is happening</DialogTitle>
            <DialogDescription id={`${id}-desc`} className="mt-1 text-[10.5px]">
              Tell other people what you saw or heard. Reports are public, appear immediately, and are marked unverified.
              Stick to what you know, and do not share phone numbers, emails or private details about anyone.
            </DialogDescription>
          </div>
          <div className="space-y-3 p-4">
            <Field label="Headline" htmlFor={`${id}-title`} error={firstError("title")} hint={`${title.trim().length}/140`}>
              <Input
                id={`${id}-title`}
                value={title}
                maxLength={140}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Flooded road near Mile 3 market"
                required
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="State" htmlFor={`${id}-state`} error={firstError("stateId")}>
                <NativeSelect
                  id={`${id}-state`}
                  className={SELECT_CLASS}
                  value={stateId}
                  onChange={(event) => {
                    setStateId(event.target.value);
                    setLga("");
                  }}
                  required
                >
                  <option value="">Choose a state</option>
                  {STATES.map((state) => (
                    <option key={state.id} value={state.id}>{state.name}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field
                label="Local government (optional)"
                htmlFor={`${id}-lga`}
                error={firstError("lga")}
              >
                <NativeSelect
                  id={`${id}-lga`}
                  className={SELECT_CLASS}
                  value={lga}
                  onChange={(event) => setLga(event.target.value)}
                  disabled={!stateId || lgas.isPending}
                >
                  <option value="">{stateId ? (lgas.isPending ? "Loading…" : "Not sure / skip") : "Choose a state first"}</option>
                  {(lgas.data ?? []).map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="City, town or area (optional)" htmlFor={`${id}-place`} error={firstError("place")}>
                <Input
                  id={`${id}-place`}
                  value={place}
                  maxLength={80}
                  onChange={(event) => setPlace(event.target.value)}
                  placeholder="e.g. Mile 3, Diobu"
                />
              </Field>
              <Field label="Topic" htmlFor={`${id}-category`} error={firstError("category")}>
                <NativeSelect
                  id={`${id}-category`}
                  className={SELECT_CLASS}
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {COMMUNITY_CATEGORIES.map((value) => (
                    <option key={value} value={value}>{COMMUNITY_CATEGORY_LABELS[value]}</option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <Field
              label="What happened?"
              htmlFor={`${id}-body`}
              error={firstError("body")}
              hint={`${body.trim().length}/2000 · say what you saw yourself and what you only heard`}
            >
              <Textarea
                id={`${id}-body`}
                value={body}
                maxLength={2000}
                onChange={(event) => setBody(event.target.value)}
                className="min-h-28"
                required
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="When (optional)" htmlFor={`${id}-when`} error={firstError("occurredAt")}>
                <Input
                  id={`${id}-when`}
                  type="datetime-local"
                  value={occurredAt}
                  onChange={(event) => setOccurredAt(event.target.value)}
                />
              </Field>
              <Field
                label="Source link (optional)"
                htmlFor={`${id}-evidence`}
                error={firstError("evidenceUrl")}
                hint="A news article or official post, starting with https://"
              >
                <Input
                  id={`${id}-evidence`}
                  type="url"
                  inputMode="url"
                  value={evidenceUrl}
                  maxLength={300}
                  onChange={(event) => setEvidenceUrl(event.target.value)}
                  placeholder="https://"
                />
              </Field>
            </div>
            {photosOn ? (
              <Field
                label={`Photos (optional, up to ${maxPhotos})`}
                htmlFor={`${id}-photos`}
                hint={
                  config.data?.photosReview
                    ? "JPEG, PNG or WebP. Location data is removed. Photos appear after a reviewer approves them."
                    : "JPEG, PNG or WebP. Location data is removed. Photos are not verified, and they can be hidden if flagged."
                }
              >
                <label className="flex h-8 cursor-pointer items-center gap-2 rounded-md border border-line bg-canvas-2 px-2.5 text-[11px] text-muted hover:border-line-2 focus-within:outline-2 focus-within:outline-info">
                  <ImagePlus className="size-3.5" aria-hidden />
                  {files.length > 0 ? `${files.length} photo${files.length === 1 ? "" : "s"} chosen` : "Choose photos"}
                  <input
                    id={`${id}-photos`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="sr-only"
                    onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, maxPhotos))}
                  />
                </label>
              </Field>
            ) : null}
            <Field
              label="Display name (optional)"
              htmlFor={`${id}-name`}
              error={firstError("authorName")}
              hint="Shown publicly. Leave empty to post as Anonymous. No account is needed."
            >
              <Input
                id={`${id}-name`}
                value={authorName}
                maxLength={30}
                onChange={(event) => setAuthorName(event.target.value)}
                autoComplete="nickname"
              />
            </Field>
            {/* Honeypot: hidden from people, tempting to bots. */}
            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Website
                <input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
              </label>
            </div>
            {held ? (
              <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] leading-relaxed text-warning">
                Your report was saved but is being checked first, because it looks like it may be spam or may break the
                rules. It will appear once a reviewer approves it, and you will see a notice under Replies.
                <button type="button" className="ml-1 underline" onClick={() => onOpenChange(false)}>Close</button>
              </p>
            ) : null}
            {postedWithProblem ? (
              <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] text-warning">
                {postedWithProblem.message}{" "}
                <Link href={`/community/${postedWithProblem.id}`} className="underline" onClick={() => onOpenChange(false)}>
                  Open your report
                </Link>
              </p>
            ) : null}
            {formError ? (
              <p role="alert" className="rounded-md border border-critical/40 bg-critical/10 px-3 py-2 text-[11px] text-critical">
                {formError}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="max-w-sm text-[10px] leading-relaxed text-faint">
                By posting you agree to the{" "}
                <Link href="/terms" target="_blank" className="underline">Terms of use</Link> and{" "}
                <Link href="/community-rules" target="_blank" className="underline">Community rules</Link>. Posts that
                break the rules, spread dangerous claims or expose private details may be hidden or removed. Not for
                emergencies: call 112.
              </p>
              <Button type="submit" variant="primary" disabled={busy || held || postedWithProblem !== null || !title.trim() || !body.trim() || !stateId}>
                {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
                {busy ? (files.length > 0 ? "Posting and uploading…" : "Posting…") : "Post report"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
