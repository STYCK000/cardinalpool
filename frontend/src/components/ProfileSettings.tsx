import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  FlaskConical,
  KeyRound,
  LogOut,
  MailCheck,
  Minus,
  Monitor,
  Moon,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Star,
  Sun,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDemoMode } from '../context/DemoModeContext';
import { ThemePreference, useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';
import {
  RatingReview,
  RatingSummary,
  UserProfile,
  VerificationRequestItem,
  VerificationType,
} from '../types';
import { Pill, Spinner, StatusPill, btn, cardCls, inputCls, labelCls } from './ui';

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxWidth = 840;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
}> = [
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'light', label: 'Light', Icon: Sun },
  { id: 'system', label: 'System', Icon: Monitor },
];

export const ProfileSettings: React.FC<{
  refreshSignal?: number;
  onOpenDemoControls?: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
}> = ({ refreshSignal = 0, onOpenDemoControls, onOpenLegal }) => {
  const { user, canToggleDemo, toggleDemoMode, refreshUser, setSession, logout } = useAuth();
  const { demoEnabled } = useDemoMode();
  const { preference, setPreference } = useTheme();
  const themeIndex = THEME_OPTIONS.findIndex((o) => o.id === preference);
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [vehicleMake, setVehicleMake] = useState(user?.vehicle_make || '');
  const [vehicleModel, setVehicleModel] = useState(user?.vehicle_model || '');
  const [vehicleColor, setVehicleColor] = useState(user?.vehicle_color || '');
  const [vehiclePlate, setVehiclePlate] = useState(user?.vehicle_plate_number || '');
  const [seatCapacity, setSeatCapacity] = useState(user?.vehicle_seat_capacity || 3);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ratingSummary, setRatingSummary] = useState<RatingSummary | null>(null);
  const [reviews, setReviews] = useState<RatingReview[]>([]);

  // Verification Center state
  const [verifications, setVerifications] = useState<VerificationRequestItem[]>([]);
  const [activeDocForm, setActiveDocForm] = useState<VerificationType | null>(null);
  const [docNumber, setDocNumber] = useState('');
  const [docImage, setDocImage] = useState<string | null>(null);
  const [docConsent, setDocConsent] = useState(false);
  const [submittingDoc, setSubmittingDoc] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  // Account security & privacy state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [erasureConfirmOpen, setErasureConfirmOpen] = useState(false);
  const [submittingErasure, setSubmittingErasure] = useState(false);
  const [erasureNotice, setErasureNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Keep local form state synced whenever active account or profile changes (e.g. Demo <-> Live switch)
  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    setDepartment(user.department || '');
    setVehicleMake(user.vehicle_make || '');
    setVehicleModel(user.vehicle_model || '');
    setVehicleColor(user.vehicle_color || '');
    setVehiclePlate(user.vehicle_plate_number || '');
    setSeatCapacity(user.vehicle_seat_capacity || 3);
  }, [
    user?.id,
    user?.full_name,
    user?.department,
    user?.vehicle_make,
    user?.vehicle_model,
    user?.vehicle_color,
    user?.vehicle_plate_number,
    user?.vehicle_seat_capacity,
  ]);

  const loadVerifications = () => {
    apiRequest<{ requests?: VerificationRequestItem[] }>('/users/verifications')
      .then((res) => setVerifications(Array.isArray(res?.requests) ? res.requests : []))
      .catch(() => setVerifications([]));
  };

  useEffect(() => {
    apiRequest<{ summary?: RatingSummary; reviews?: RatingReview[] }>('/ratings/me')
      .then((res) => {
        if (res?.summary) setRatingSummary(res.summary);
        setReviews(Array.isArray(res?.reviews) ? res.reviews : []);
      })
      .catch(() => {});
    loadVerifications();
  }, [refreshSignal]);

  if (!user) return null;

  const handleSendEmailOtp = async () => {
    setVerifyNotice(null);
    try {
      const res = await apiRequest<{ message: string; devOtp?: string }>('/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email: user.email }),
      });
      setVerifyNotice({ type: 'success', text: res.message });
      setDevOtpHint(res.devOtp ?? null);
    } catch (err) {
      setVerifyNotice({ type: 'error', text: (err as Error).message });
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyNotice(null);
    setVerifyingOtp(true);
    try {
      const res = await apiRequest<{ message: string; token: string; user: UserProfile }>(
        '/auth/verify-otp',
        { method: 'POST', body: JSON.stringify({ email: user.email, otp: otpInput.trim() }) }
      );
      setSession(res.token, res.user);
      setOtpInput('');
      setDevOtpHint(null);
      setVerifyNotice({ type: 'success', text: res.message });
    } catch (err) {
      setVerifyNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDocForm) return;
    if (!docImage) {
      setVerifyNotice({
        type: 'error',
        text: 'Please upload a clear photo of your ID or LTO Driver\'s License before submitting.',
      });
      return;
    }
    if (!docConsent) {
      setVerifyNotice({
        type: 'error',
        text: 'Please confirm data privacy consent (RA 10173) before uploading your document photo.',
      });
      return;
    }
    setVerifyNotice(null);
    setSubmittingDoc(true);
    try {
      const res = await apiRequest<{ message: string }>('/users/verifications', {
        method: 'POST',
        body: JSON.stringify({
          verificationType: activeDocForm,
          documentNumber: docNumber.trim(),
          documentImage: docImage,
        }),
      });
      setVerifyNotice({ type: 'success', text: res.message });
      setActiveDocForm(null);
      setDocNumber('');
      setDocImage(null);
      setDocConsent(false);
      loadVerifications();
    } catch (err) {
      setVerifyNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmittingDoc(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordNotice(null);
    if (newPassword.length < 8) {
      setPasswordNotice({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordNotice({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setChangingPassword(true);
    try {
      const res = await apiRequest<{ message: string; token?: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (res.token && !demoEnabled) {
        setSession(res.token, user);
      }
      setPasswordNotice({ type: 'success', text: res.message });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPasswordNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setChangingPassword(false);
    }
  };

  const handleRequestErasure = async () => {
    setSubmittingErasure(true);
    setErasureNotice(null);
    try {
      await apiRequest('/support/reports', {
        method: 'POST',
        body: JSON.stringify({
          category: 'ACCOUNT_ERASURE',
          details: `[Account Deactivation & RA 10173 Data Erasure] User ${user.full_name} (${user.email}, ID ${user.university_id_number}) requested account deactivation and erasure of personal verification data.`,
        }),
      });
      setErasureConfirmOpen(false);
      setErasureNotice({
        type: 'success',
        text: 'Deactivation and RA 10173 data erasure request submitted. Campus administrators will process your request and confirm by email.',
      });
    } catch (err) {
      setErasureNotice({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmittingErasure(false);
    }
  };

  const latestCampusReq = verifications.find((v) => v.verification_type === 'CAMPUS_ID');
  const latestDriverReq = verifications.find((v) => v.verification_type === 'DRIVER_LICENSE');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);

    try {
      const vFields = [vehicleMake.trim(), vehicleModel.trim(), vehicleColor.trim(), vehiclePlate.trim()];
      const filledVehicleCount = vFields.filter(Boolean).length;
      if (filledVehicleCount > 0 && filledVehicleCount < 4) {
        setError('Please complete all four vehicle fields (make, model, color, and plate number) to save your vehicle.');
        setSaving(false);
        return;
      }

      const payload: Record<string, unknown> = { fullName: fullName.trim(), department: department.trim() };
      if (filledVehicleCount === 4) {
        payload.vehicle = {
          make: vehicleMake.trim(),
          model: vehicleModel.trim(),
          color: vehicleColor.trim(),
          plateNumber: vehiclePlate.trim(),
          seatCapacity: Number(seatCapacity),
        };
      }

      await apiRequest('/users/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshUser();
      setSavedMsg('Profile and vehicle details saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const initials = user.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className={`${cardCls} flex flex-col gap-3.5 p-5 sm:flex-row sm:items-center sm:p-6`}>
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <div
            aria-hidden
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#9E1B22]/40 bg-gradient-to-br from-[#201012] via-[#120C0C] to-[#0A0909] font-display text-xl font-bold text-[#F5B841]"
          >
            {initials || 'M'}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-xl font-bold tracking-[-0.025em] text-slate-900">
              {user.full_name}
            </h1>
            <p className="truncate text-sm text-slate-500">{user.email}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {user.university_role === 'FACULTY' ? 'Faculty' : 'Student'} · ID{' '}
              <span className="font-mono">{user.university_id_number}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
          {user.email_verified ? (
            <Pill tone="green">
              <UserCheck className="h-3.5 w-3.5" />
              Email verified
            </Pill>
          ) : (
            <Pill tone="amber">
              <Clock className="h-3.5 w-3.5" />
              Email unverified
            </Pill>
          )}
          {user.campus_id_verified && (
            <Pill tone="green">
              <ShieldCheck className="h-3.5 w-3.5" />
              ID verified
            </Pill>
          )}
          {user.driver_verified && (
            <Pill tone="sky">
              <Car className="h-3.5 w-3.5" />
              Verified driver
            </Pill>
          )}
        </div>
      </div>

      {/* Verification Center */}
      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div>
          <h3 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-hig-label">
            <ShieldCheck className="h-4 w-4 text-hig-accent" />
            Verification Center
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
            Verify your Mapúa email, campus ID, and driver&apos;s license to show trusted badges on your profile.
          </p>
        </div>

        {verifyNotice && (
          <div
            role={verifyNotice.type === 'error' ? 'alert' : 'status'}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              verifyNotice.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-50 text-emerald-900'
                : 'border-rose-500/30 bg-rose-50 text-rose-800'
            }`}
          >
            <p>{verifyNotice.text}</p>
            {import.meta.env.DEV && devOtpHint && (
              <button
                type="button"
                onClick={() => setOtpInput(devOtpHint)}
                className="mt-1.5 inline-block rounded border border-emerald-500/40 bg-white/80 px-2 py-0.5 font-mono font-bold tracking-widest text-emerald-900 dark:bg-black/30 dark:text-[#30D158]"
              >
                Dev OTP: {devOtpHint} (fill)
              </button>
            )}
          </div>
        )}

        {/* Email OTP completion if skipped */}
        {!user.email_verified && (
          <div className="space-y-3 rounded-[16px] border border-amber-500/30 bg-amber-50/70 p-4 dark:bg-amber-500/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-hig-label">
                <MailCheck className="h-4 w-4 text-amber-700" />
                Verify Your Mapúa Email
              </div>
              <button type="button" onClick={handleSendEmailOtp} className={btn('secondary', 'sm')}>
                Send 6-Digit Code
              </button>
            </div>
            <form onSubmit={handleVerifyEmailOtp} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                aria-label="6-digit email verification code"
                placeholder="Enter 6-digit code"
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="min-h-[44px] w-40 rounded-[12px] border-[1.5px] border-transparent bg-hig-elevated px-3 py-1.5 text-center font-mono text-[16px] font-bold tracking-[0.25em] text-hig-label focus:border-hig-accent focus:outline-none focus:ring-[3px] focus:ring-[var(--hig-accent-ring)] sm:text-sm"
              />
              <button
                type="submit"
                disabled={verifyingOtp || otpInput.length !== 6}
                className={btn('primary', 'sm')}
              >
                {verifyingOtp && <Spinner className="h-3.5 w-3.5" />}
                Verify Email
              </button>
            </form>
          </div>
        )}

        {/* Campus ID & Driver License status cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-surface-2 p-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <FileCheck2 className="h-4 w-4 text-accent" />
                  Mapúa Campus ID
                </span>
                {user.campus_id_verified ? (
                  <Pill tone="green">Verified</Pill>
                ) : latestCampusReq ? (
                  <StatusPill status={latestCampusReq.status} />
                ) : (
                  <Pill>Not submitted</Pill>
                )}
              </div>
              <p className="text-xs text-slate-500">
                ID #{user.university_id_number}
                {latestCampusReq?.status === 'REJECTED' && latestCampusReq.rejection_reason
                  ? ` · ${latestCampusReq.rejection_reason}`
                  : ''}
              </p>
            </div>
            {!user.campus_id_verified && latestCampusReq?.status !== 'PENDING' && (
              <button
                type="button"
                onClick={() => {
                  setActiveDocForm('CAMPUS_ID');
                  setDocNumber(user.university_id_number);
                  setDocImage(null);
                  setDocConsent(false);
                }}
                className={btn('secondary', 'sm')}
              >
                {latestCampusReq?.status === 'REJECTED' ? 'Resubmit Mapúa ID' : 'Verify Mapúa ID'}
              </button>
            )}
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-surface-2 p-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Car className="h-4 w-4 text-gold-400" />
                  Driver&apos;s License
                </span>
                {user.driver_verified ? (
                  <Pill tone="green">Verified</Pill>
                ) : latestDriverReq ? (
                  <StatusPill status={latestDriverReq.status} />
                ) : (
                  <Pill>Not submitted</Pill>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {latestDriverReq?.status === 'REJECTED' && latestDriverReq.rejection_reason
                  ? latestDriverReq.rejection_reason
                  : 'Adds a Verified Driver shield on your posted carpools.'}
              </p>
            </div>
            {!user.driver_verified && latestDriverReq?.status !== 'PENDING' && (
              <button
                type="button"
                onClick={() => {
                  setActiveDocForm('DRIVER_LICENSE');
                  setDocNumber('');
                  setDocImage(null);
                  setDocConsent(false);
                }}
                className={btn('secondary', 'sm')}
              >
                {latestDriverReq?.status === 'REJECTED' ? "Resubmit License" : "Verify Driver's License"}
              </button>
            )}
          </div>
        </div>

        {/* Document submission form */}
        {activeDocForm && (
          <form
            onSubmit={handleSubmitVerification}
            className="space-y-3 rounded-[16px] border border-[var(--hig-separator)] bg-surface-2 p-4 animate-fade-in"
          >
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-hig-label">
                Submit {activeDocForm === 'CAMPUS_ID' ? 'Mapúa Campus ID' : "Driver's License"}
              </span>
              <button
                type="button"
                onClick={() => setActiveDocForm(null)}
                className="cursor-pointer text-[13px] font-medium text-slate-500 hover:text-hig-label"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="doc-number" className={labelCls}>
                  {activeDocForm === 'CAMPUS_ID' ? 'Mapúa ID Number' : 'LTO License Number'}
                </label>
                <input
                  id="doc-number"
                  type="text"
                  required
                  value={docNumber}
                  onChange={(e) => setDocNumber(e.target.value)}
                  placeholder={activeDocForm === 'CAMPUS_ID' ? '2023104821' : 'N01-23-456789'}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="doc-photo" className={labelCls}>
                  Document Photo (Required)
                </label>
                <label
                  htmlFor="doc-photo"
                  className="flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[12px] border border-dashed border-slate-300 bg-hig-elevated px-3 py-2.5 text-[13px] font-medium text-slate-600 transition hover:border-hig-accent hover:text-hig-label"
                >
                  <Upload className="h-3.5 w-3.5 text-hig-accent" />
                  {docImage ? 'Replace Photo' : 'Upload Clear Photo'}
                </label>
                <input
                  id="doc-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      setDocImage(await compressImageToDataUrl(file));
                    } catch (err) {
                      setVerifyNotice({ type: 'error', text: (err as Error).message });
                    }
                  }}
                />
              </div>
            </div>
            {docImage && (
              <img
                src={docImage}
                alt="Document preview"
                className="max-h-40 rounded-xl border border-slate-200 object-contain"
              />
            )}

            <div className="rounded-[12px] border border-[var(--hig-separator)] bg-hig-elevated p-3 text-[12px] leading-relaxed text-slate-600">
              <p>
                <strong>Data Privacy Notice (RA 10173):</strong> Your{' '}
                {activeDocForm === 'CAMPUS_ID' ? 'Mapúa Campus ID' : "LTO Driver's License"} photo is used solely to verify your identity for the Mapúa campus carpool pilot. Access is strictly limited to designated CardiRide administrators and is never shown to riders or other drivers.
              </p>
              <label className="mt-2.5 flex cursor-pointer items-start gap-2 font-medium text-hig-label">
                <input
                  type="checkbox"
                  checked={docConsent}
                  onChange={(e) => setDocConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#8F161D]"
                />
                <span>
                  I consent to processing this document photo under the{' '}
                  {onOpenLegal ? (
                    <button
                      type="button"
                      onClick={() => onOpenLegal('privacy')}
                      className="cursor-pointer font-semibold text-hig-accent underline-offset-2 hover:underline"
                    >
                      CardiRide Data Privacy Policy (RA 10173)
                    </button>
                  ) : (
                    'CardiRide Data Privacy Policy (RA 10173)'
                  )}
                  .
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActiveDocForm(null)} className={btn('ghost', 'sm')}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingDoc || !docNumber.trim() || !docImage || !docConsent}
                className={btn('primary', 'sm')}
              >
                {submittingDoc && <Spinner className="h-3.5 w-3.5" />}
                Submit for Review
              </button>
            </div>
          </form>
        )}
      </section>

      <form onSubmit={handleSave} className={`${cardCls} space-y-6 p-5 sm:p-6`}>
        {savedMsg && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-50 p-3 text-sm text-emerald-900 animate-fade-in"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            {savedMsg}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-50 p-3 text-sm text-rose-800 animate-fade-in"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            {error}
          </div>
        )}

        <section className="space-y-4">
          <h3 className="text-base font-bold tracking-[-0.02em] text-slate-900">Your details</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-name" className={labelCls}>
                Full name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="profile-dept" className={labelCls}>
                School or department
              </label>
              <input
                id="profile-dept"
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-2xl border border-slate-200 bg-surface-2 p-4 sm:p-5">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold tracking-[-0.02em] text-slate-900">
              <Car className="h-4 w-4 text-accent" />
              Vehicle
            </h3>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
              Add all four vehicle details to turn on Driver mode. Riders see this information when they book.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              aria-label="Vehicle make"
              placeholder="Make, e.g. Toyota"
              value={vehicleMake}
              onChange={(e) => setVehicleMake(e.target.value)}
              className={inputCls}
            />
            <input
              type="text"
              aria-label="Vehicle model"
              placeholder="Model, e.g. Vios"
              value={vehicleModel}
              onChange={(e) => setVehicleModel(e.target.value)}
              className={inputCls}
            />
            <input
              type="text"
              aria-label="Vehicle color"
              placeholder="Color, e.g. Silver"
              value={vehicleColor}
              onChange={(e) => setVehicleColor(e.target.value)}
              className={inputCls}
            />
            <input
              type="text"
              aria-label="Plate number"
              placeholder="Plate number, e.g. NGA 4821"
              value={vehiclePlate}
              onChange={(e) => setVehiclePlate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <span className={labelCls}>Passenger seats you can offer</span>
            <div className="inline-flex items-center gap-3 rounded-full border border-[var(--hig-separator)] bg-surface-2 p-1">
              <button
                type="button"
                disabled={seatCapacity <= 1}
                onClick={() => setSeatCapacity((s) => Math.max(1, s - 1))}
                aria-label="Decrease passenger seats"
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-hig-elevated text-hig-label shadow-sm transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="h-4 w-4" strokeWidth={2.4} />
              </button>
              <span
                aria-live="polite"
                className="min-w-[70px] text-center font-display text-[17px] font-bold tabular-nums text-hig-label"
              >
                {seatCapacity} {seatCapacity === 1 ? 'seat' : 'seats'}
              </span>
              <button
                type="button"
                disabled={seatCapacity >= 8}
                onClick={() => setSeatCapacity((s) => Math.min(8, s + 1))}
                aria-label="Increase passenger seats"
                className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-hig-elevated text-hig-label shadow-sm transition active:scale-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-4 w-4" strokeWidth={2.4} />
              </button>
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={`${btn('primary')} w-full sm:w-auto sm:px-6`}>
            {saving && <Spinner />}
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Admin-Only Interactive Demo Version Toggle (e.g. brcdelacruz@mymail.mapua.edu.ph) */}
      {canToggleDemo && (
        <section className={`${cardCls} space-y-3.5 border-amber-500/30 p-5 sm:p-6`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-[#FFD60A]">
                <FlaskConical className="h-5 w-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-hig-label">
                    Demo Version
                  </h3>
                  <Pill tone={demoEnabled ? 'amber' : 'neutral'}>
                    {demoEnabled ? 'Sandbox Active' : 'Admin Only'}
                  </Pill>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-slate-500">
                  Switch into the offline Dual-Side Driver &amp; Rider simulator for demos and QA without affecting live Mapúa trips or wallets.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={demoEnabled}
              aria-label="Toggle Demo Version"
              onClick={() => toggleDemoMode(!demoEnabled)}
              className={`relative mt-1 inline-flex h-8 w-[52px] shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--hig-accent-ring)] ${
                demoEnabled ? 'bg-amber-500 dark:bg-[#FFD60A]' : 'bg-surface-3'
              }`}
            >
              <span
                className={`h-6 w-6 rounded-full bg-white shadow-sm transition-transform duration-200 ease-hig-spring ${
                  demoEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {demoEnabled && onOpenDemoControls && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hig-separator)] pt-3">
              <span className="text-[12.5px] text-slate-500">
                Your live admin session stays saved — toggle off anytime to return.
              </span>
              <button
                type="button"
                onClick={onOpenDemoControls}
                className={btn('secondary', 'sm')}
              >
                <FlaskConical className="h-3.5 w-3.5 text-amber-600 dark:text-[#FFD60A]" />
                Open Demo Controls
              </button>
            </div>
          )}
        </section>
      )}

      {/* Appearance */}
      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div>
          <h3 className="text-[17px] font-semibold tracking-[-0.01em] text-hig-label">Appearance</h3>
          <p className="mt-1 text-[13px] text-slate-500">
            Dark mode reduces glare for night drives. Light mode offers crisp contrast outdoors.
          </p>
        </div>
        <div
          role="radiogroup"
          aria-label="Appearance"
          className="relative grid grid-cols-3 rounded-full border border-slate-200 bg-surface-2 p-0.5 text-[13px] font-medium sm:max-w-sm"
        >
          <span
            aria-hidden
            className="absolute inset-y-0.5 left-0.5 w-[calc((100%-0.25rem)/3)] rounded-full bg-thumb shadow-thumb transition-transform duration-300 ease-apple"
            style={{ transform: `translateX(${Math.max(themeIndex, 0) * 100}%)` }}
          />
          {THEME_OPTIONS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={preference === id}
              onClick={() => setPreference(id)}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9E1B22] ${
                preference === id ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.9} />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Two-Way CardiRide Rating Summary */}
      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-bold tracking-[-0.02em] text-slate-900">
              <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
              Your CardiRide Rating
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Verified ratings from fellow Mapúa riders and drivers after completed trips.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-50 px-3.5 py-2">
            <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
            <span className="font-display text-lg font-bold tabular-nums text-slate-900">
              {ratingSummary?.avg_rating != null ? ratingSummary.avg_rating.toFixed(1) : 'New'}
            </span>
            <span className="text-xs text-slate-500">
              ({ratingSummary?.rating_count ?? 0} {ratingSummary?.rating_count === 1 ? 'review' : 'reviews'})
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-surface-2 p-3.5">
            <div className="text-slate-500">As Driver</div>
            <div className="mt-1 flex items-center gap-1 font-semibold tabular-nums text-slate-900">
              {ratingSummary?.as_driver_avg != null ? (
                <>
                  <span>{ratingSummary.as_driver_avg.toFixed(1)}</span>
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                </>
              ) : (
                'No ratings yet'
              )}
              <span className="font-normal text-slate-500">({ratingSummary?.as_driver_count ?? 0})</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-surface-2 p-3.5">
            <div className="text-slate-500">As Rider</div>
            <div className="mt-1 flex items-center gap-1 font-semibold tabular-nums text-slate-900">
              {ratingSummary?.as_rider_avg != null ? (
                <>
                  <span>{ratingSummary.as_rider_avg.toFixed(1)}</span>
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                </>
              ) : (
                'No ratings yet'
              )}
              <span className="font-normal text-slate-500">({ratingSummary?.as_rider_count ?? 0})</span>
            </div>
          </div>
        </div>

        {reviews.length > 0 && (
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="text-xs font-semibold text-slate-700">Recent Feedback</div>
            {reviews.slice(0, 5).map((rev) => (
              <div key={rev.id} className="space-y-1 rounded-xl border border-slate-200 bg-surface-2 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {rev.rater_name}{' '}
                    <span className="font-normal text-slate-500">
                      ({rev.rater_role === 'RIDER' ? 'Rider' : 'Driver'})
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 font-semibold tabular-nums text-amber-700">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                    {rev.stars}/5
                  </span>
                </div>
                {rev.comment && <p className="text-slate-600">{rev.comment}</p>}
                <div className="text-[11px] text-slate-400">
                  {rev.origin_name} · {new Date(rev.created_at).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Account Security & Change Password */}
      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div>
          <h3 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-hig-label">
            <KeyRound className="h-4 w-4 text-hig-accent" />
            Account Security
          </h3>
          <p className="mt-1 text-[13px] text-slate-500">
            Update your password anytime. Changing your password signs out older sessions on other devices.
          </p>
        </div>

        {passwordNotice && (
          <div
            role={passwordNotice.type === 'error' ? 'alert' : 'status'}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              passwordNotice.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-50 text-emerald-900'
                : 'border-rose-500/30 bg-rose-50 text-rose-800'
            }`}
          >
            {passwordNotice.text}
          </div>
        )}

        <form onSubmit={handleChangePassword} className="space-y-3">
          <div>
            <label htmlFor="sec-current-pw" className={labelCls}>
              Current password
            </label>
            <input
              id="sec-current-pw"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sec-new-pw" className={labelCls}>
                New password
              </label>
              <input
                id="sec-new-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="sec-confirm-pw" className={labelCls}>
                Confirm new password
              </label>
              <input
                id="sec-confirm-pw"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className={inputCls}
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={changingPassword || !currentPassword || !newPassword || !confirmNewPassword}
              className={`${btn('secondary', 'sm')} w-full sm:w-auto`}
            >
              {changingPassword && <Spinner className="h-3.5 w-3.5" />}
              Update Password
            </button>
          </div>
        </form>
      </section>

      {/* Legal, Data Privacy (RA 10173) & Account Controls */}
      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div>
          <h3 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-hig-label">
            <FileText className="h-4 w-4 text-hig-accent" />
            Privacy &amp; Account Controls
          </h3>
          <p className="mt-1 text-[13px] text-slate-500">
            Review pilot terms, exercise your Philippine Data Privacy Act (RA 10173) rights, or sign out.
          </p>
        </div>

        {onOpenLegal && (
          <div className="hig-grouped-list">
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="hig-grouped-row flex min-h-[48px] w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
            >
              <span>Terms of Service</span>
              <span className="text-[12px] text-slate-500">View →</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hig-grouped-row flex min-h-[48px] w-full cursor-pointer items-center justify-between px-4 py-3 text-left text-[14px] font-medium text-hig-label transition hover:bg-surface-2"
            >
              <span>Data Privacy Policy (RA 10173)</span>
              <span className="text-[12px] text-slate-500">View →</span>
            </button>
          </div>
        )}

        {erasureNotice && (
          <div
            role={erasureNotice.type === 'error' ? 'alert' : 'status'}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              erasureNotice.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-50 text-emerald-900'
                : 'border-rose-500/30 bg-rose-50 text-rose-800'
            }`}
          >
            {erasureNotice.text}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--hig-separator)] pt-4">
          {!erasureConfirmOpen ? (
            <button
              type="button"
              onClick={() => setErasureConfirmOpen(true)}
              className={btn('ghost', 'sm')}
            >
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              Request Account Deactivation / Data Erasure
            </button>
          ) : (
            <div className="w-full space-y-2.5 rounded-[14px] border border-rose-500/30 bg-rose-500/[0.06] p-3.5 text-[12.5px] text-slate-600">
              <p className="font-medium text-hig-label">
                Submit a RA 10173 deactivation and data erasure request?
              </p>
              <p>
                Our campus pilot administrators will verify no active trips or pending payouts remain, then deactivate your account and erase uploaded ID photos.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setErasureConfirmOpen(false)}
                  className={btn('secondary', 'sm')}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submittingErasure}
                  onClick={handleRequestErasure}
                  className={btn('danger', 'sm')}
                >
                  {submittingErasure && <Spinner className="h-3.5 w-3.5" />}
                  Confirm Request
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            className={`${btn('danger', 'sm')} ml-auto`}
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
};
