"use client";

import { useEffect, useState } from "react";
import { medicalCouncilLabel, type VerificationReviewItem, type VerificationStatus } from "@/lib/contract";
import { fetchVerificationQueue, reviewVerification } from "@/lib/verification";
import { Icon } from "./icon";
import { VerificationStatusPill } from "./profile-page";

type QueueStatus = Exclude<VerificationStatus, "none">;
const tabs: { value: QueueStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Declined" }
];

function formatDate(value?: string): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function VerificationReview({ token, onBack, onDecided }: { token: string; onBack: () => void; onDecided: () => void }) {
  const [status, setStatus] = useState<QueueStatus>("pending");
  const [queue, setQueue] = useState<{ status: QueueStatus; items: VerificationReviewItem[] } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [reload, setReload] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchVerificationQueue(token, status, controller.signal)
      .then((items) => { if (!controller.signal.aborted) { setQueue({ status, items }); setLoadError(""); } })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setLoadError(failure instanceof Error ? failure.message : "Verification requests could not be loaded."); });
    return () => controller.abort();
  }, [token, status, reload]);

  const items = queue?.status === status ? queue.items : null;

  async function decide(item: VerificationReviewItem, decision: "approve" | "decline") {
    if (busyId) return;
    if (decision === "approve" && !window.confirm(`Approve ${item.fullName} as a verified doctor? Check the registration on the council register first.`)) return;
    setBusyId(item.userId);
    setNotice("");
    setActionError("");
    try {
      const note = notes[item.userId]?.trim();
      await reviewVerification(token, { userId: item.userId, decision, note: note || undefined });
      setQueue((current) => current && { ...current, items: current.items.filter((entry) => entry.userId !== item.userId) });
      setNotice(decision === "approve" ? `${item.fullName} is now a verified doctor.` : `Declined ${item.fullName}'s request.`);
      onDecided();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : "The decision could not be saved. Please try again.");
    } finally { setBusyId(null); }
  }

  return <div className="profile-scroll">
    <div className="profile-subheader">
      <button type="button" className="back-button" aria-label="Back to profile" onClick={onBack}><Icon name="arrowLeft" size={18} /></button>
      <div>
        <h2>Verification requests</h2>
        <p>Check each registration on the council register before approving</p>
      </div>
    </div>
    <div className="profile-page review-page">
      <div className="review-tabs" role="group" aria-label="Filter requests">
        {tabs.map((tab) => <button key={tab.value} type="button" aria-pressed={status === tab.value} onClick={() => { setStatus(tab.value); setNotice(""); setActionError(""); }}>{tab.label}</button>)}
        <button type="button" className="review-refresh" onClick={() => setReload((value) => value + 1)}>Refresh</button>
      </div>
      <div aria-live="polite">
        {notice && <p className="review-notice">{notice}</p>}
        {actionError && <div className="request-error" role="alert"><span>{actionError}</span></div>}
      </div>
      {loadError && <div className="request-error" role="alert"><span>{loadError}</span></div>}
      {!loadError && !items && <p className="review-empty">Loading requests…</p>}
      {!loadError && items?.length === 0 && <p className="review-empty">No {status} requests.</p>}
      {items?.map((item) => <article className="profile-card review-item" key={item.userId} aria-labelledby={`review-${item.userId}`}>
        <div className="verification-card-head">
          <div className="review-who">
            <h4 id={`review-${item.userId}`}>{item.fullName}</h4>
            <small>{item.email}</small>
          </div>
          <VerificationStatusPill status={item.status} />
        </div>
        <dl className="profile-rows">
          <div><dt>Phone</dt><dd>{item.phone}</dd></div>
          <div><dt>Registration number</dt><dd>{item.registrationNumber}</dd></div>
          <div><dt>Medical council</dt><dd>{medicalCouncilLabel(item.council)}</dd></div>
          <div><dt>Year of registration</dt><dd>{item.registrationYear}</dd></div>
          <div><dt>Submitted</dt><dd>{formatDate(item.submittedAt)}</dd></div>
          {item.reviewedAt && <div><dt>Reviewed</dt><dd>{formatDate(item.reviewedAt)}{item.reviewedBy ? ` by ${item.reviewedBy}` : ""}</dd></div>}
          {item.reviewNote && <div><dt>Note</dt><dd>{item.reviewNote}</dd></div>}
        </dl>
        <label className="review-note-field">
          <span>Note to the doctor (shown when declined)</span>
          <textarea rows={2} maxLength={500} value={notes[item.userId] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [item.userId]: event.target.value }))} disabled={busyId === item.userId} />
        </label>
        <div className="form-actions">
          {item.status !== "declined" && <button type="button" className="decline-button" disabled={busyId !== null} onClick={() => void decide(item, "decline")}>{item.status === "approved" ? "Revoke" : "Decline"}</button>}
          {item.status !== "approved" && <button type="button" className="approve-button" disabled={busyId !== null} onClick={() => void decide(item, "approve")}><Icon name="check" size={15} />Approve</button>}
        </div>
      </article>)}
    </div>
  </div>;
}
