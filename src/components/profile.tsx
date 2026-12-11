"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ageBandOptions, medicalCouncilOptions, roleOptions, specialtyOptions, verificationDetailsSchema,
  verificationDocumentTypes, verificationMaxDocumentBytes,
  type ProfileRequest, type VerificationDetails, type VerificationDocumentKind, type VerificationResponse, type VerificationStatus
} from "@/lib/contract";
import { fetchVerification, submitVerification, VerificationAuthError } from "@/lib/verification";
import { Icon } from "./icon";

export type ProfileScreen = "profile" | "verify";

const statusLabels: Record<VerificationStatus, string> = {
  not_verified: "NOT VERIFIED",
  pending: "UNDER REVIEW",
  verified: "VERIFIED",
  rejected: "NOT APPROVED"
};

const consentText = "These details are mine and accurate. Medeula checks them against the medical council register and keeps the documents only for verification.";

export function ProfilePanel({ screen, token, name, email, profile, onNavigate, onAuthExpired }: {
  screen: ProfileScreen;
  token: string;
  name?: string;
  email: string;
  profile: ProfileRequest | null;
  onNavigate: (screen: ProfileScreen | "chat") => void;
  onAuthExpired: () => void;
}) {
  const [verification, setVerification] = useState<VerificationResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const expired = useRef(onAuthExpired);
  useEffect(() => { expired.current = onAuthExpired; }, [onAuthExpired]);
  const profileHeading = useRef<HTMLHeadingElement>(null);
  // Switching screens unmounts the control that had focus, so move focus to the new screen's heading.
  useEffect(() => { if (screen === "profile") profileHeading.current?.focus({ preventScroll: true }); }, [screen]);

  useEffect(() => {
    const controller = new AbortController();
    fetchVerification(token, controller.signal).then((value) => { setVerification(value); setLoadError(""); }).catch((failure: unknown) => {
      if (controller.signal.aborted) return;
      if (failure instanceof VerificationAuthError) { expired.current(); return; }
      setLoadError(failure instanceof Error ? failure.message : "Your verification status could not be loaded.");
    });
    return () => controller.abort();
  }, [token, attempt]);

  if (screen === "verify") {
    return <VerificationForm
      token={token}
      defaultName={verification?.details?.fullName ?? name ?? ""}
      previous={verification}
      onCancel={() => onNavigate("profile")}
      onAuthExpired={onAuthExpired}
      onSubmitted={(value) => { setVerification(value); setNotice("Thanks. Your details were submitted for review. We'll update your status once they are checked."); onNavigate("profile"); }}
    />;
  }

  const status = verification?.status;
  const roleLabel = roleOptions.find((option) => option.value === profile?.role)?.label;
  const ageLabel = ageBandOptions.find((option) => option.value === profile?.ageBand)?.label;
  const submitted = verification?.submittedAt ? new Date(verification.submittedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  const description = status === "verified" ? "You're a verified doctor. You can contribute case studies that train Medeula."
    : status === "pending" ? `We're checking your registration against the ${verification?.details?.council ?? "medical council"} register${submitted ? `. Submitted ${submitted}` : ""}.`
      : status === "rejected" ? "We couldn't confirm your registration. Check your details and documents, then submit again."
        : "Verified doctors can contribute case studies that train Medeula.";

  return <div className="profile-page">
    <div className="profile-inner">
      <div className="eyebrow"><span/>YOUR PROFILE</div>
      <div className="profile-identity">
        <span className="profile-avatar" aria-hidden="true">{(name || email).trim().charAt(0).toUpperCase()}</span>
        <div><h1 ref={profileHeading} tabIndex={-1}>{name || "Your account"}</h1><p>{email}</p></div>
      </div>

      {notice && <div className="profile-notice" role="status"><Icon name="check" size={15}/><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice("")}><Icon name="close" size={13}/></button></div>}

      {profile && <>
        <div className="profile-section-label">ABOUT YOU</div>
        <div className="field-group">
          <div className="field-row static"><span className="field-label">ROLE</span><span className="field-value">{roleLabel}</span></div>
          <div className="field-row static"><span className="field-label">AGE RANGE</span><span className="field-value">{ageLabel}</span></div>
        </div>
      </>}

      <div className="profile-section-label">VERIFICATION</div>
      <section className="verify-card" aria-labelledby="verify-title" aria-busy={!verification && !loadError}>
        <div className="verify-card-head">
          <h2 id="verify-title">Doctor verification</h2>
          <span className={`status-pill ${status ?? "loading"}`}>{status ? statusLabels[status] : loadError ? "UNAVAILABLE" : "CHECKING…"}</span>
        </div>
        {loadError ? <p className="verify-copy">{loadError}</p> : <p className="verify-copy">{description}</p>}
        {status === "rejected" && verification?.reviewNote && <p className="verify-note">{verification.reviewNote}</p>}
        {loadError ? <button className="pill-button" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }}>Try again</button>
          : status && status !== "verified" && <button className="pill-button" onClick={() => onNavigate("verify")}>{status === "not_verified" ? "Get verified" : status === "pending" ? "Update submission" : "Submit again"}</button>}
      </section>
    </div>
  </div>;
}

// Order used to move focus to the first problem after a failed submit.
const fieldOrder: (keyof VerificationDetails | VerificationDocumentKind)[] = ["fullName", "phone", "specialty", "hospital", "registrationNumber", "council", "registrationYear", "certificate", "idProof"];
type FieldErrors = Partial<Record<keyof VerificationDetails | VerificationDocumentKind, string>>;
type FormState = { fullName: string; phone: string; specialty: string; hospital: string; registrationNumber: string; council: string; registrationYear: string };

const documentCopy: Record<VerificationDocumentKind, { title: string; hint: string }> = {
  certificate: { title: "Registration certificate", hint: "PDF or photo, up to 10 MB" },
  idProof: { title: "ID proof", hint: "Government ID, front side, up to 10 MB" }
};

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function VerificationForm({ token, defaultName, previous, onCancel, onSubmitted, onAuthExpired }: {
  token: string;
  defaultName: string;
  previous: VerificationResponse | null;
  onCancel: () => void;
  onSubmitted: (value: VerificationResponse) => void;
  onAuthExpired: () => void;
}) {
  const details = previous?.details;
  const [form, setForm] = useState<FormState>({
    fullName: defaultName,
    phone: details?.phone ?? "",
    specialty: details?.specialty ?? "",
    hospital: details?.hospital ?? "",
    registrationNumber: details?.registrationNumber ?? "",
    council: details?.council ?? "",
    registrationYear: details?.registrationYear ? String(details.registrationYear) : ""
  });
  const [files, setFiles] = useState<Partial<Record<VerificationDocumentKind, File>>>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const titleHeading = useRef<HTMLHeadingElement>(null);
  const currentYear = new Date().getFullYear();

  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); titleHeading.current?.focus({ preventScroll: true }); }, []);

  function update(field: keyof FormState, value: string) {
    setForm((state) => ({ ...state, [field]: value }));
    setErrors((state) => ({ ...state, [field]: undefined }));
  }

  function chooseFile(kind: VerificationDocumentKind, file: File | undefined) {
    if (!file) return;
    let error: string | undefined;
    if (!(verificationDocumentTypes as readonly string[]).includes(file.type)) error = "Choose a PDF, JPEG, PNG or WebP file.";
    else if (file.size > verificationMaxDocumentBytes) error = "This file is larger than 10 MB.";
    setErrors((state) => ({ ...state, [kind]: error }));
    setFiles((state) => ({ ...state, [kind]: error ? undefined : file }));
  }

  async function submit() {
    if (submitting) return;
    const parsed = verificationDetailsSchema.safeParse({ ...form, consent });
    const next: FieldErrors = {};
    if (!parsed.success) for (const issue of parsed.error.issues) {
      const key = issue.path[0] as keyof VerificationDetails;
      next[key] ??= issue.message;
    }
    if (!files.certificate) next.certificate = errors.certificate ?? "Upload your registration certificate.";
    if (!files.idProof) next.idProof = errors.idProof ?? "Upload your ID proof.";
    setErrors(next);
    const firstInvalid = fieldOrder.find((key) => next[key]);
    if (firstInvalid) document.getElementById(`verify-${firstInvalid}`)?.focus();
    if (!parsed.success || !files.certificate || !files.idProof) {
      setSubmitError("Some details need your attention.");
      return;
    }
    setSubmitError("");
    setSubmitting(true);
    try {
      onSubmitted(await submitVerification(token, parsed.data, { certificate: files.certificate, idProof: files.idProof }));
    } catch (failure) {
      if (failure instanceof VerificationAuthError) { onAuthExpired(); return; }
      setSubmitError(failure instanceof Error ? failure.message : "Your verification could not be submitted. Please try again.");
    } finally { setSubmitting(false); }
  }

  const field = (id: keyof FormState, label: string, control: ReactNode) => <div className={`field-row ${errors[id] ? "invalid" : ""}`}>
    <label className="field-label" htmlFor={`verify-${id}`}>{label}</label>
    {control}
    {errors[id] && <span className="field-error" id={`verify-${id}-error`}>{errors[id]}</span>}
  </div>;
  const inputProps = (id: keyof FormState) => ({
    id: `verify-${id}`,
    value: form[id],
    "aria-invalid": errors[id] ? true : undefined,
    "aria-describedby": errors[id] ? `verify-${id}-error` : undefined,
    onChange: (event: { target: { value: string } }) => update(id, event.target.value),
    disabled: submitting
  });

  return <div className="profile-page" ref={scroller}>
    <div className="verify-header">
      <button className="back-button" type="button" aria-label="Back to profile" onClick={onCancel}><Icon name="back" size={17}/></button>
      <div><h1 ref={titleHeading} tabIndex={-1}>Doctor verification</h1><p>Verified doctors can contribute case studies</p></div>
    </div>
    <form className="profile-inner verify-form" noValidate aria-label="Doctor verification" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <div className="profile-section-label">YOUR DETAILS</div>
      <div className="field-group">
        {field("fullName", "FULL NAME, AS REGISTERED", <input {...inputProps("fullName")} autoComplete="name" maxLength={120} required/>)}
        {field("phone", "PHONE", <input {...inputProps("phone")} type="tel" autoComplete="tel" inputMode="tel" maxLength={20} placeholder="+91 98765 43210" required/>)}
        {field("specialty", "SPECIALTY", <div className="select-wrap"><select {...inputProps("specialty")} required>
          <option value="" disabled>Choose a specialty</option>
          {specialtyOptions.map((option) => <option key={option} value={option}>{option}</option>)}
        </select><Icon name="chevronDown" size={16}/></div>)}
        {field("hospital", "HOSPITAL / CLINIC", <input {...inputProps("hospital")} autoComplete="organization" maxLength={160} required/>)}
        {field("registrationNumber", "REGISTRATION NUMBER", <input {...inputProps("registrationNumber")} maxLength={40} autoCapitalize="characters" spellCheck={false} required/>)}
        {field("council", "MEDICAL COUNCIL", <div className="select-wrap"><select {...inputProps("council")} required>
          <option value="" disabled>Choose a council</option>
          {medicalCouncilOptions.map((option) => <option key={option} value={option}>{option}</option>)}
        </select><Icon name="chevronDown" size={16}/></div>)}
        {field("registrationYear", "YEAR OF REGISTRATION", <input {...inputProps("registrationYear")} inputMode="numeric" maxLength={4} placeholder={String(currentYear)} onChange={(event) => update("registrationYear", event.target.value.replace(/\D/g, "").slice(0, 4))} required/>)}
      </div>

      <div className="profile-section-label">DOCUMENTS</div>
      <div className="document-grid">
        {(["certificate", "idProof"] as const).map((kind) => {
          const file = files[kind];
          return <div key={kind} className={`document-card ${file ? "chosen" : ""} ${errors[kind] ? "invalid" : ""}`}>
            <div className="document-head">
              <span className="document-icon"><Icon name={file ? "check" : "file"} size={16}/></span>
              <div><strong>{documentCopy[kind].title}</strong><span>{file ? `${file.name} · ${formatSize(file.size)}` : documentCopy[kind].hint}</span></div>
            </div>
            <label className={`document-button ${submitting ? "disabled" : ""}`}>
              <input id={`verify-${kind}`} type="file" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp" disabled={submitting} aria-label={`${documentCopy[kind].title}, ${file ? "replace file" : "choose file"}`} aria-describedby={errors[kind] ? `verify-${kind}-error` : undefined} onChange={(event) => { chooseFile(kind, event.target.files?.[0]); event.target.value = ""; }}/>
              <Icon name="upload" size={15}/>{file ? "Replace file" : "Choose file"}
            </label>
            {errors[kind] && <span className="field-error" id={`verify-${kind}-error`}>{errors[kind]}</span>}
          </div>;
        })}
      </div>

      <label className={`consent-row ${errors.consent ? "invalid" : ""}`}>
        <input type="checkbox" checked={consent} required disabled={submitting} onChange={(event) => { setConsent(event.target.checked); setErrors((state) => ({ ...state, consent: undefined })); }}/>
        <span className="consent-box" aria-hidden="true"><Icon name="check" size={13}/></span>
        <span>{consentText}</span>
      </label>

      {submitError && <div className="request-error verify-error" role="alert">{submitError}</div>}
      {!consent && <p className="verify-hint" id="verify-submit-hint">Tick the confirmation above to submit.</p>}
      <div className="verify-actions">
        <button className="pill-button secondary" type="button" onClick={onCancel} disabled={submitting}>Cancel</button>
        <button className="pill-button primary" type="submit" disabled={!consent || submitting} aria-describedby={consent ? undefined : "verify-submit-hint"}>{submitting ? "Submitting…" : "Submit for verification"}</button>
      </div>
    </form>
  </div>;
}
