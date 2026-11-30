import React, { useState } from 'react';
import { Star, X } from 'lucide-react';
import { apiRequest } from '../services/api';
import { Spinner, btn, cardCls, inputCls } from './ui';

interface RatingModalProps {
  bookingId: string;
  targetName: string;
  targetRole: 'DRIVER' | 'RIDER';
  tripSummary: string;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

const QUICK_TAGS: Record<'DRIVER' | 'RIDER', string[]> = {
  DRIVER: ['Safe driving', 'On time', 'Clean vehicle', 'Friendly & respectful'],
  RIDER: ['Ready at pick-up', 'Punctual', 'Friendly & respectful', 'Great communication'],
};

export const RatingModal: React.FC<RatingModalProps> = ({
  bookingId,
  targetName,
  targetRole,
  tripSummary,
  onClose,
  onSubmitted,
}) => {
  const [stars, setStars] = useState<number>(5);
  const [hoverStars, setHoverStars] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const combinedComment = [
      selectedTags.length > 0 ? selectedTags.join(' · ') : '',
      comment.trim(),
    ]
      .filter(Boolean)
      .join(' — ');

    try {
      const res = await apiRequest<{ message: string }>('/ratings', {
        method: 'POST',
        body: JSON.stringify({
          bookingId,
          stars,
          comment: combinedComment || undefined,
        }),
      });
      onSubmitted(res.message);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const activeStars = hoverStars || stars;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-md animate-overlay-in">
      <div className={`${cardCls} w-full max-w-md overflow-hidden shadow-lift animate-sheet-in`}>
        <div className="flex items-center justify-between border-b border-[#D62818]/30 bg-[#0A0909] px-5 py-4 text-[#EDE8E0]">
          <div>
            <h2 className="font-display text-base font-bold tracking-[-0.02em]">
              Rate {targetRole === 'DRIVER' ? 'Your Driver' : 'Your Rider'}
            </h2>
            <p className="mt-0.5 text-xs text-[#A8A097]">{tripSummary}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#A8A097] transition hover:bg-white/10 hover:text-[#EDE8E0]"
            aria-label="Close rating modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="text-center">
            <p className="text-sm font-semibold text-slate-900">
              How was your ride with <span className="text-accent">{targetName}</span>?
            </p>
            <div className="mt-3 flex items-center justify-center gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onMouseEnter={() => setHoverStars(value)}
                  onMouseLeave={() => setHoverStars(0)}
                  onClick={() => setStars(value)}
                  className="rounded-full p-1 transition hover:scale-110 focus:outline-none"
                  aria-label={`${value} star${value > 1 ? 's' : ''}`}
                >
                  <Star
                    className={`h-8 w-8 transition ${
                      value <= activeStars
                        ? 'fill-amber-400 text-amber-500'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs font-semibold text-amber-700">
              {activeStars === 5
                ? 'Excellent!'
                : activeStars === 4
                  ? 'Great ride'
                  : activeStars === 3
                    ? 'Good'
                    : activeStars === 2
                      ? 'Could be better'
                      : 'Poor experience'}
            </p>
          </div>

          <div>
            <div className="mb-2 text-xs font-semibold text-slate-600">Quick highlights</div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TAGS[targetRole].map((tag) => {
                const selected = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      selected
                        ? 'border-[#D62818] bg-cardinal-50 text-accent'
                        : 'border-slate-200 bg-surface-2 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Additional comment (optional)
            </label>
            <textarea
              rows={3}
              maxLength={350}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={`Share a quick note about ${targetName}...`}
              className={`${inputCls} text-xs sm:text-xs`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className={btn('secondary', 'sm')}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className={btn('primary', 'sm')}>
              {submitting ? <Spinner /> : 'Submit Rating'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
