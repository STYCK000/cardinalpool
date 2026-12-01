import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Crosshair,
  GraduationCap,
  MapPin,
  Search,
  ShoppingBag,
  TrainFront,
  Utensils,
  X,
} from 'lucide-react';
import { GeoPlace, haversineKm, POPULAR_MANILA_PLACES, searchPlaces } from '../services/geo';
import { MAPUA_INTRAMUROS_COORDS } from '../types';
import { Spinner, inputCls } from './ui';

interface LocationSearchFieldProps {
  id: string;
  value: string;
  onChange: (next: string) => void;
  onSelect: (place: GeoPlace) => void;
  onPinOnMap?: () => void;
  placeholder: string;
  required?: boolean;
  /** Anchor coordinates used to compute distance labels (defaults to Mapúa Intramuros). */
  anchor?: { lat: number; lng: number };
  /** Exact name of the already-selected place so we don't re-search when already chosen. */
  selectedName?: string;
}

function getPlaceIcon(place: GeoPlace) {
  const cat = `${place.category || ''} ${place.type || ''} ${place.name}`.toLowerCase();
  if (/(cafe|coffee|restaurant|fast_food|bakery|bar|food|diner)/.test(cat)) {
    return Utensils;
  }
  if (/(lrt|mrt|station|railway|bus|terminal|pitx|train)/.test(cat)) {
    return TrainFront;
  }
  if (/(university|college|school|campus|ust|dlsu|mapúa|mapua)/.test(cat)) {
    return GraduationCap;
  }
  if (/(mall|shop|center|centre|market|plaza|robinsons|sm )/.test(cat)) {
    return ShoppingBag;
  }
  if (/(tower|building|condo|office|hospital)/.test(cat)) {
    return Building2;
  }
  return MapPin;
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (q.length < 2) return <>{text}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <span key={idx} className="font-bold text-emerald-600 dark:text-emerald-400">
            {part}
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export const LocationSearchField: React.FC<LocationSearchFieldProps> = ({
  id,
  value,
  onChange,
  onSelect,
  onPinOnMap,
  placeholder,
  required,
  anchor,
  selectedName,
}) => {
  const refAnchor = useMemo(
    () => anchor ?? { lat: MAPUA_INTRAMUROS_COORDS[0], lng: MAPUA_INTRAMUROS_COORDS[1] },
    [anchor]
  );

  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [remoteResults, setRemoteResults] = useState<GeoPlace[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trimmed = value.trim();
    if (!open || trimmed.length < 2 || (selectedName && trimmed === selectedName)) {
      setRemoteResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchPlaces(trimmed, refAnchor);
        if (!cancelled) setRemoteResults(res);
      } catch {
        if (!cancelled) setRemoteResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, open, selectedName, refAnchor]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const localSuggestions = useMemo(() => {
    const q = value.trim().toLowerCase();
    const withDist = POPULAR_MANILA_PLACES.map((p) => ({
      ...p,
      distanceKm: haversineKm(refAnchor.lat, refAnchor.lng, p.lat, p.lng),
    }));
    if (q.length < 2 || (selectedName && value.trim() === selectedName)) {
      return withDist.slice(0, 6);
    }
    return withDist.filter(
      (p) => p.name.toLowerCase().includes(q) || p.address.toLowerCase().includes(q)
    );
  }, [value, selectedName, refAnchor]);

  const combinedResults = useMemo(() => {
    const q = value.trim();
    if (q.length < 2 || (selectedName && q === selectedName)) {
      return localSuggestions;
    }
    const seen = new Set<string>();
    const merged: GeoPlace[] = [];
    for (const item of [...localSuggestions, ...remoteResults]) {
      const key = `${item.name.toLowerCase()}|${item.lat.toFixed(3)}|${item.lng.toFixed(3)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
    return merged.slice(0, 8);
  }, [value, selectedName, localSuggestions, remoteResults]);

  const showingPopular = value.trim().length < 2 || (selectedName && value.trim() === selectedName);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          id={id}
          type="text"
          required={required}
          autoComplete="off"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className={`${inputCls} rounded-full pl-10 pr-10`}
        />
        {searching ? (
          <Spinner className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        ) : value.length > 0 ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              onChange('');
              setRemoteResults([]);
              setOpen(true);
            }}
            className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-300/80 text-slate-700 transition hover:bg-slate-400/80 dark:bg-slate-600/80 dark:text-slate-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {open && (
        <div className="absolute left-0 right-0 z-40 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-lift animate-fade-in">
          <div className="flex items-center justify-between border-b border-slate-200/80 px-3.5 py-2 text-[11px] font-semibold text-slate-500">
            <span>{showingPopular ? 'Popular Manila landmarks' : 'Matching places'}</span>
            {!showingPopular && searching && <span className="text-slate-400">Searching...</span>}
          </div>

          <div className="max-h-64 divide-y divide-slate-200/70 overflow-y-auto">
            {combinedResults.length === 0 && !searching ? (
              <div className="px-4 py-5 text-center text-xs text-slate-500">
                No matching places found. Try a street name, mall, or tap &ldquo;Choose on map&rdquo; below.
              </div>
            ) : (
              combinedResults.map((place, idx) => {
                const Icon = getPlaceIcon(place);
                return (
                  <button
                    key={`${place.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      onSelect(place);
                      setOpen(false);
                    }}
                    className="flex w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-2"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-slate-600">
                      <Icon className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-slate-900">
                        <HighlightMatch text={place.name} query={showingPopular ? '' : value} />
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                        {place.distanceKm != null && (
                          <span className="font-medium tabular-nums text-slate-600">
                            {place.distanceKm} km ·{' '}
                          </span>
                        )}
                        {place.address}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {onPinOnMap && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onPinOnMap();
              }}
              className="flex w-full items-center justify-center gap-2 border-t border-slate-200 bg-surface-2/70 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-surface-2 hover:text-slate-900"
            >
              <Crosshair className="h-3.5 w-3.5 text-[#9E1B22] dark:text-[#E06C75]" />
              Choose directly on map
            </button>
          )}
        </div>
      )}
    </div>
  );
};
