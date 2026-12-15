"use client";

import { useId, useState, type ReactNode } from "react";
import {
  ageBandOptions,
  doctorVerificationRequestSchema,
  earliestRegistrationYear,
  medicalCouncilLabel,
  medicalCouncilOptions,
  phoneSchema,
  registrationNumberSchema,
  registrationYearSchema,
  roleOptions,
  type DoctorVerificationDetails,
  type DoctorVerificationResponse,
  type MedicalCouncil,
  type ProfileRequest,
  type VerificationStatus
} from "@/lib/contract";
import { submitVerification } from "@/lib/verification";
import { Icon } from "./icon";

export type ProfileView = "profile" | "verify" | "review";

const statusPill: Record<VerificationStatus, { label: string; tone: string }> = {
  none: { label: "NOT VERIFIED", tone: "neutral" },
  pending: { label: "IN REVIEW", tone: "pending" },
  approved: { label: "VERIFIED", tone: "verified" },
  declined: { label: "NOT APPROVED", tone: "declined" }
};

/** A name already written as "Dr Rao" or "dr. rao" keeps one prefix rather than becoming "Dr. Dr Rao". */
export function splitDoctorName(name: string): string {
  return name.trim().replace(/^dr\.?\s+/i, "");
}

/** Filled rosette with a check, shown after a verified doctor's name. */
export function VerifiedSeal({ size = 14 }: { size?: number }) {
  return <svg className="verified-seal" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label="Verified doctor">
    <title>Verified doctor</title>
    <path fill="currentColor" d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
    <path d="m8.5 12.2 2.3 2.3 4.7-4.9" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** The name with a "Dr." prefix and seal for verified doctors; just the name for everyone else. */
export function DisplayName({ name, verified, sealSize }: { name: string; verified: boolean; sealSize?: number }) {
  if (!verified) return <span className="display-name-text">{name}</span>;
  return <>
    <span className="dr-prefix">Dr.</span>
    <span className="display-name-text">{splitDoctorName(name)}</span>
    <VerifiedSeal size={sealSize} />
  </>;
}

export function VerificationStatusPill({ status }: { status: VerificationStatus }) {
  const pill = statusPill[status];
  return <span className={`status-pill status-${pill.tone}`}>{status === "approved" && <Icon name="check" size={12} />}{pill.label}</span>;
}

function DetailRows({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="profile-card profile-rows">
    {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function verificationRows(details: DoctorVerificationDetails, includeName = true): [string, ReactNode][] {
  return [
    ...(includeName ? [["Name", details.fullName] as [string, ReactNode]] : []),
    ["Registration number", details.registrationNumber],
    ["Medical council", medicalCouncilLabel(details.council)],
    ["Year of registration", String(details.registrationYear)]
  ];
}

export function ProfileOverview({ name, email, profile, verification, verificationState, onVerify, onReview, onRetry }: {
  name: string;
  email: string;
  profile: ProfileRequest | null;
  verification: DoctorVerificationResponse | null;
  verificationState: "loading" | "ready" | "failed";
  onVerify: () => void;
  onReview: () => void;
  onRetry: () => void;
}) {
  const status = verification?.status ?? "none";
  const roleLabel = roleOptions.find((option) => option.value === profile?.role)?.label;
  const ageLabel = ageBandOptions.find((option) => option.value === profile?.ageBand)?.label;

  return <div className="profile-scroll"><div className="profile-page">
    <div className="eyebrow"><span />YOUR PROFILE</div>
    <div className="profile-identity">
      <span className="profile-avatar" aria-hidden="true">{(name.trim()[0] ?? email[0] ?? "?").toUpperCase()}</span>
      <div><h2 className={`display-name ${status === "approved" ? "is-doctor" : ""}`}><DisplayName name={name} verified={status === "approved"} sealSize={20} /></h2><p>{email}</p></div>
    </div>

    <h3 className="profile-section-label">ABOUT YOU</h3>
    <DetailRows rows={[["Role", roleLabel ?? "Not set"], ["Age range", ageLabel ?? "Not set"]]} />

    <h3 className="profile-section-label">VERIFICATION</h3>
    <section className="profile-card verification-card" aria-labelledby="doctor-verification-title" aria-busy={verificationState === "loading" || undefined}>
      <div className="verification-card-head">
        <h4 id="doctor-verification-title">Doctor verification</h4>
        {verificationState === "ready" && <VerificationStatusPill status={status} />}
      </div>
      {verificationState === "loading" && <p>Checking your verification status…</p>}
      {verificationState === "failed" && <>
        <p>Your verification status could not be loaded right now.</p>
        <button type="button" className="outline-button" onClick={onRetry}>Try again</button>
      </>}
      {verificationState === "ready" && status === "none" && <>
        <p>Verified doctors can contribute case studies that train Medeula.</p>
        <button type="button" className="ink-button" onClick={onVerify}>Get verified</button>
      </>}
      {verificationState === "ready" && status === "pending" && <>
        <p>Thanks. We&apos;re checking your registration against the {verification?.details ? medicalCouncilLabel(verification.details.council) : "medical council"} register. This usually takes a few working days.</p>
        {verification?.details && <DetailRows rows={verificationRows(verification.details)} />}
      </>}
      {verificationState === "ready" && status === "approved" && <>
        <p>You&apos;re a verified doctor. You can contribute case studies that train Medeula.</p>
        {verification?.details && <DetailRows rows={verificationRows(verification.details)} />}
      </>}
      {verificationState === "ready" && status === "declined" && <>
        <p>We couldn&apos;t match these details with the medical council register. Check them and send them again.</p>
        {verification?.reviewNote && <p className="verification-note"><strong>Reviewer note:</strong> {verification.reviewNote}</p>}
        <button type="button" className="ink-button" onClick={onVerify}>Try again</button>
      </>}
    </section>

    {verification?.isReviewer && <>
      <h3 className="profile-section-label">REVIEWER</h3>
      <section className="profile-card verification-card" aria-labelledby="reviewer-title">
        <div className="verification-card-head"><h4 id="reviewer-title">Verification requests</h4></div>
        <p>Approve or decline doctors after checking their registration on the council register.</p>
        <button type="button" className="outline-button" onClick={onReview}>Review requests</button>
      </section>
    </>}
  </div></div>;
}

/** Keeps digits only, at most ten. A pasted +91 or leading 0 trunk prefix is dropped so the local number survives. */
export function tenDigitPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) return digits.slice(2, 12);
  if (digits.length > 10 && digits.startsWith("0")) return digits.slice(1, 11);
  return digits.slice(0, 10);
}

type FieldName = "fullName" | "phone" | "registrationNumber" | "council" | "registrationYear";

function fieldError(field: FieldName, value: string): string {
  if (field === "fullName") return value.trim().length >= 2 ? "" : "Enter your name as it appears on your registration.";
  if (field === "phone") {
    if (!value.trim()) return "Enter your phone number.";
    const parsed = phoneSchema.safeParse(value);
    return parsed.success ? "" : parsed.error.issues[0]?.message ?? "Enter a valid phone number.";
  }
  if (field === "registrationNumber") {
    if (!value.trim()) return "Enter your registration number.";
    const parsed = registrationNumberSchema.safeParse(value);
    return parsed.success ? "" : parsed.error.issues[0]?.message ?? "Enter a valid registration number.";
  }
  if (field === "council") return value ? "" : "Choose the council you are registered with.";
  if (!/^\d{4}$/.test(value.trim())) return "Enter the four-digit year.";
  return registrationYearSchema.safeParse(Number(value)).success ? "" : `Enter a year from ${earliestRegistrationYear} to ${new Date().getFullYear()}.`;
}

export function DoctorVerificationForm({ token, defaultName, previous, onCancel, onSubmitted }: {
  token: string;
  defaultName: string;
  previous?: DoctorVerificationDetails;
  onCancel: () => void;
  onSubmitted: (response: DoctorVerificationResponse) => void;
}) {
  const id = useId();
  const [values, setValues] = useState<Record<FieldName, string>>({
    fullName: previous?.fullName ?? defaultName,
    phone: previous?.phone ?? "",
    registrationNumber: previous?.registrationNumber ?? "",
    council: previous?.council ?? "",
    registrationYear: previous ? String(previous.registrationYear) : ""
  });
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const errors = Object.fromEntries((Object.keys(values) as FieldName[]).map((field) => [field, fieldError(field, values[field])])) as Record<FieldName, string>;
  const ready = consent && Object.values(errors).every((message) => !message);

  function update(field: FieldName, value: string) { setValues((current) => ({ ...current, [field]: value })); }
  function touch(field: FieldName) { setTouched((current) => ({ ...current, [field]: true })); }

  async function submit() {
    setTouched({ fullName: true, phone: true, registrationNumber: true, council: true, registrationYear: true });
    if (!ready || submitting) return;
    const parsed = doctorVerificationRequestSchema.safeParse({
      fullName: values.fullName,
      phone: values.phone,
      registrationNumber: values.registrationNumber,
      council: values.council as MedicalCouncil,
      registrationYear: Number(values.registrationYear),
      consent: true
    });
    if (!parsed.success) { setError("Check the highlighted details and try again."); return; }
    setSubmitting(true);
    setError("");
    try {
      onSubmitted(await submitVerification(token, parsed.data));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your verification request could not be sent. Please try again.");
      setSubmitting(false);
    }
  }

  function row(field: FieldName, label: string, control: (props: { id: string; "aria-invalid"?: true; "aria-describedby"?: string; onBlur: () => void }) => ReactNode) {
    const showError = touched[field] && errors[field];
    const inputId = `${id}-${field}`;
    return <div className={`field-row ${showError ? "invalid" : ""}`}>
      <label htmlFor={inputId}>{label}</label>
      {control({ id: inputId, "aria-invalid": showError ? true : undefined, "aria-describedby": showError ? `${inputId}-error` : undefined, onBlur: () => touch(field) })}
      {showError && <small className="field-error" id={`${inputId}-error`}>{errors[field]}</small>}
    </div>;
  }

  return <div className="profile-scroll">
    <div className="profile-subheader">
      <button type="button" className="back-button" aria-label="Back to profile" onClick={onCancel}><Icon name="arrowLeft" size={18} /></button>
      <div>
        <h2>Doctor verification</h2>
        <p>Verified doctors can contribute case studies</p>
      </div>
    </div>
    <form className="profile-page verification-form" noValidate aria-label="Doctor verification" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <h3 className="profile-section-label">YOUR DETAILS</h3>
      <div className="profile-card field-card">
        {row("fullName", "Full name, as registered", (props) => <input {...props} type="text" autoComplete="name" maxLength={120} value={values.fullName} onChange={(event) => update("fullName", event.target.value)} />)}
        {row("phone", "Phone", (props) => <input {...props} type="tel" autoComplete="tel-national" inputMode="numeric" placeholder="9876543210" value={values.phone} onChange={(event) => update("phone", tenDigitPhone(event.target.value))} />)}
        {row("registrationNumber", "Registration number", (props) => <input {...props} type="text" autoComplete="off" spellCheck={false} maxLength={40} value={values.registrationNumber} onChange={(event) => update("registrationNumber", event.target.value)} />)}
        {row("council", "Medical council", (props) => <div className="select-wrap">
          <select {...props} value={values.council} onChange={(event) => update("council", event.target.value)}>
            <option value="" disabled>Choose a council</option>
            {medicalCouncilOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <Icon name="chevronDown" size={16} />
        </div>)}
        {row("registrationYear", "Year of registration", (props) => <input {...props} type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder={String(new Date().getFullYear())} value={values.registrationYear} onChange={(event) => update("registrationYear", event.target.value.replace(/\D/g, ""))} />)}
      </div>

      <label className="consent-box">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        <span>These details are mine and accurate. Medeula checks them against the medical council register and keeps them only for verification.</span>
      </label>

      {error && <div className="request-error" role="alert"><span>{error}</span></div>}
      <div className="form-actions">
        <button type="button" className="outline-button" onClick={onCancel} disabled={submitting}>Cancel</button>
        <button type="submit" className="ink-button" disabled={!ready || submitting}>{submitting ? "Submitting…" : "Submit for verification"}</button>
      </div>
    </form>
  </div>;
}
