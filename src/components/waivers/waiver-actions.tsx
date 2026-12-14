"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Eye,
  Link2,
  MonitorSmartphone,
  MoreHorizontal,
  Pencil,
  QrCode,
  Rocket,
  Share2,
  TextCursorInput,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { roleAtLeast, type Role } from "@/lib/permissions";
import type { TemplateStatus } from "@/lib/waiver-list";

/** What actions need to know about a waiver, on or off the current page. */
export interface WaiverTarget {
  id: string;
  name: string;
  status: TemplateStatus;
  deletable: boolean;
  recordCount: number;
}

export type WaiverDialog =
  | { kind: "delete"; targets: WaiverTarget[] }
  | { kind: "archive"; targets: WaiverTarget[] }
  | { kind: "rename"; target: WaiverTarget }
  | null;

export const SIGNED_DELETE_REASON =
  "Signed waivers can't be deleted — they're legal records. Archive it instead.";
export const PUBLISHED_DELETE_REASON =
  "Published waivers keep their version history permanently. Archive it instead.";

export function deleteBlockedReason(target: WaiverTarget): string | null {
  if (target.deletable) return null;
  return target.recordCount > 0 ? SIGNED_DELETE_REASON : PUBLISHED_DELETE_REASON;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function deleteSummary(deleted: number, skippedSigned: number, skippedPublished: number): string {
  const parts = [`${plural(deleted, "waiver")} deleted`];
  if (skippedSigned) parts.push(`${skippedSigned} skipped (has signatures)`);
  if (skippedPublished) parts.push(`${skippedPublished} skipped (published history)`);
  return parts.join(" · ");
}

export function signingUrl(appUrl: string, slug: string): string {
  return `${appUrl || window.location.origin}/w/${slug}`;
}

export function WaiverRowMenu({
  target,
  slug,
  role,
  appUrl,
  onDialog,
  onDuplicate,
  onPublish,
  onRestore,
  onArchiveNow,
  onCopyLink,
  onDownloadQr,
}: {
  target: WaiverTarget;
  slug: string;
  role: Role;
  appUrl: string;
  onDialog: (dialog: WaiverDialog) => void;
  onDuplicate: (target: WaiverTarget) => void;
  onPublish: (target: WaiverTarget) => void;
  onRestore: (targets: WaiverTarget[]) => void;
  onArchiveNow: (targets: WaiverTarget[]) => void;
  onCopyLink: (slug: string) => void;
  onDownloadQr: (slug: string) => void;
}) {
  const canEdit = roleAtLeast(role, "staff");
  const canAdmin = roleAtLeast(role, "admin");
  const blocked = deleteBlockedReason(target);
  const { status } = target;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${target.name}`} />}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem render={<Link href={`/waivers/${target.id}`} />}>
          <Pencil /> {canEdit ? "Edit" : "Open"}
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href={`/waivers/${target.id}?preview=1`} />}>
          <Eye /> Preview
        </DropdownMenuItem>
        {status === "published" && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Share2 /> Share
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-48">
              <DropdownMenuItem onClick={() => onCopyLink(slug)}>
                <Link2 /> Copy signing link
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onDownloadQr(slug)}>
                <QrCode /> Download QR code
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => window.open(`${appUrl || window.location.origin}/kiosk/${slug}`, "_blank", "noopener")}
              >
                <MonitorSmartphone /> Open kiosk mode
              </DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {canEdit && (
          <>
            <DropdownMenuItem onClick={() => onDuplicate(target)}>
              <Copy /> Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDialog({ kind: "rename", target })}>
              <TextCursorInput /> Rename
            </DropdownMenuItem>
            {status === "draft" && (
              <DropdownMenuItem onClick={() => onPublish(target)}>
                <Rocket /> Publish
              </DropdownMenuItem>
            )}
          </>
        )}
        {canAdmin && (
          <>
            {status === "archived" ? (
              <DropdownMenuItem onClick={() => onRestore([target])}>
                <ArchiveRestore /> Restore
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                onClick={() =>
                  status === "published" ? onDialog({ kind: "archive", targets: [target] }) : onArchiveNow([target])
                }
              >
                <Archive /> Archive
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {/* A disabled item ignores pointer events, so the wrapper carries the tooltip. */}
            <div title={blocked ?? undefined}>
              <DropdownMenuItem
                variant="destructive"
                disabled={Boolean(blocked)}
                aria-description={blocked ?? undefined}
                onClick={() => onDialog({ kind: "delete", targets: [target] })}
              >
                <Trash2 /> Delete
              </DropdownMenuItem>
            </div>
            {blocked && (
              <p className="px-1.5 pt-0.5 pb-1 text-xs leading-snug text-muted-foreground">{blocked}</p>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WaiverDialogs({
  dialog,
  pending,
  onClose,
  onConfirmDelete,
  onConfirmArchive,
  onConfirmRename,
}: {
  dialog: WaiverDialog;
  pending: boolean;
  onClose: () => void;
  onConfirmDelete: (targets: WaiverTarget[]) => void;
  onConfirmArchive: (targets: WaiverTarget[]) => void;
  onConfirmRename: (target: WaiverTarget, name: string) => void;
}) {
  const open = dialog !== null;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent className="sm:max-w-md">
        {dialog?.kind === "delete" && <DeleteBody targets={dialog.targets} pending={pending} onClose={onClose} onConfirm={onConfirmDelete} />}
        {dialog?.kind === "archive" && <ArchiveBody targets={dialog.targets} pending={pending} onClose={onClose} onConfirm={onConfirmArchive} />}
        {dialog?.kind === "rename" && (
          <RenameBody key={dialog.target.id} target={dialog.target} pending={pending} onClose={onClose} onConfirm={onConfirmRename} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function DeleteBody({
  targets,
  pending,
  onClose,
  onConfirm,
}: {
  targets: WaiverTarget[];
  pending: boolean;
  onClose: () => void;
  onConfirm: (targets: WaiverTarget[]) => void;
}) {
  const eligible = targets.filter((t) => t.deletable);
  const skippedSigned = targets.filter((t) => !t.deletable && t.recordCount > 0).length;
  const skippedPublished = targets.length - eligible.length - skippedSigned;
  const single = targets.length === 1 ? targets[0] : null;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {single ? `Delete “${single.name}”?` : `Delete ${plural(eligible.length, "waiver")}?`}
        </DialogTitle>
        <DialogDescription>
          {single
            ? "This waiver has never been signed. This can't be undone."
            : `${eligible.length === 1 ? "It has" : "They have"} never been signed. This can't be undone.`}
        </DialogDescription>
      </DialogHeader>
      {!single && (skippedSigned > 0 || skippedPublished > 0) && (
        <ul className="space-y-1 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          {skippedSigned > 0 && <li>{plural(skippedSigned, "waiver")} will be skipped because {skippedSigned === 1 ? "it has" : "they have"} signatures.</li>}
          {skippedPublished > 0 && <li>{plural(skippedPublished, "waiver")} will be skipped because {skippedPublished === 1 ? "it was" : "they were"} published. Archive {skippedPublished === 1 ? "it" : "them"} instead.</li>}
        </ul>
      )}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
        <Button variant="destructive" disabled={pending || eligible.length === 0} onClick={() => onConfirm(targets)}>
          {pending ? "Deleting…" : single ? "Delete waiver" : `Delete ${plural(eligible.length, "waiver")}`}
        </Button>
      </DialogFooter>
    </>
  );
}

function ArchiveBody({
  targets,
  pending,
  onClose,
  onConfirm,
}: {
  targets: WaiverTarget[];
  pending: boolean;
  onClose: () => void;
  onConfirm: (targets: WaiverTarget[]) => void;
}) {
  const single = targets.length === 1 ? targets[0] : null;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{single ? `Archive “${single.name}”?` : `Archive ${plural(targets.length, "waiver")}?`}</DialogTitle>
        <DialogDescription>
          The public link, QR code and kiosk will stop accepting new signatures. Existing signed waivers stay available to view and export. You can restore it at any time.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
        <Button variant="destructive" disabled={pending} onClick={() => onConfirm(targets)}>
          {pending ? "Archiving…" : single ? "Archive waiver" : `Archive ${plural(targets.length, "waiver")}`}
        </Button>
      </DialogFooter>
    </>
  );
}

function RenameBody({
  target,
  pending,
  onClose,
  onConfirm,
}: {
  target: WaiverTarget;
  pending: boolean;
  onClose: () => void;
  onConfirm: (target: WaiverTarget, name: string) => void;
}) {
  const [name, setName] = useState(target.name);
  const trimmed = name.trim();
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed && trimmed !== target.name) onConfirm(target, trimmed);
      }}
    >
      <DialogHeader>
        <DialogTitle>Rename waiver</DialogTitle>
        <DialogDescription>Signers see this name. Published versions and signed waivers are not changed.</DialogDescription>
      </DialogHeader>
      <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={200} aria-label="Waiver name" autoFocus />
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={pending || !trimmed || trimmed === target.name}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
