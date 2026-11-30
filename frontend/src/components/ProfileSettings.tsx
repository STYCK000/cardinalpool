import React, { useEffect, useState } from 'react';
import { AlertTriangle, Car, CheckCircle2, Monitor, Moon, Star, Sun, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemePreference, useTheme } from '../context/ThemeContext';
import { apiRequest } from '../services/api';
import { RatingReview, RatingSummary } from '../types';
import { Spinner, btn, cardCls, inputCls, labelCls } from './ui';

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: string | number }>;
}> = [
  { id: 'dark', label: 'Obsidian', Icon: Moon },
  { id: 'light', label: 'Daylight', Icon: Sun },
  { id: 'system', label: 'System', Icon: Monitor },
];

export const ProfileSettings: React.FC = () => {
  const { user, refreshUser } = useAuth();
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

  useEffect(() => {
    apiRequest<{ summary: RatingSummary; reviews: RatingReview[] }>('/ratings/me')
      .then((res) => {
        setRatingSummary(res.summary);
        setReviews(res.reviews);
      })
      .catch(() => {});
  }, []);

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);

    try {
      const payload: Record<string, unknown> = { fullName, department };
      if (vehicleMake && vehicleModel && vehicleColor && vehiclePlate) {
        payload.vehicle = {
          make: vehicleMake,
          model: vehicleModel,
          color: vehicleColor,
          plateNumber: vehiclePlate,
          seatCapacity: Number(seatCapacity),
        };
      }

      await apiRequest('/users/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await refreshUser();
      setSavedMsg('Profile and vehicle details updated! You can now switch between Rider and Driver modes.');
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
      <div className={`${cardCls} flex flex-wrap items-center gap-4 p-5 sm:p-6`}>
        <div
          aria-hidden
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#D62818]/40 bg-[#0A0909] font-display text-xl font-bold text-[#F5B841]"
        >
          {initials || 'M'}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold tracking-[-0.025em] text-slate-900">{user.full_name}</h1>
          <p className="truncate text-sm text-slate-500">{user.email}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {user.university_role === 'FACULTY' ? 'Faculty' : 'Student'} · ID{' '}
            <span className="font-mono">{user.university_id_number}</span>
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <UserCheck className="h-3.5 w-3.5" />
          Verified Mapúan
        </span>
      </div>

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
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Fill in all four fields to unlock Driver mode. Riders see this when they book with you.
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
            <label htmlFor="profile-seats" className={labelCls}>
              Passenger seats you can offer
            </label>
            <input
              id="profile-seats"
              type="number"
              min={1}
              max={8}
              value={seatCapacity}
              onChange={(e) => setSeatCapacity(Number(e.target.value))}
              className={`${inputCls} w-28`}
            />
          </div>
        </section>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className={`${btn('primary')} w-full sm:w-auto sm:px-6`}>
            {saving && <Spinner />}
            {saving ? 'Saving' : 'Save changes'}
          </button>
        </div>
      </form>

      {/* Appearance */}
      <section className={`${cardCls} space-y-4 p-5 sm:p-6`}>
        <div>
          <h3 className="text-base font-bold tracking-[-0.02em] text-slate-900">Appearance</h3>
          <p className="mt-0.5 text-[13px] text-slate-500">
            Obsidian is tuned for night drives and low glare; switch to Daylight for bright outdoor commutes.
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
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D62818] ${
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
    </div>
  );
};
