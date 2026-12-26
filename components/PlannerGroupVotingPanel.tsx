'use client';

import React, { useState, useEffect, useCallback } from 'react';
import type { PublicPollView } from '@/lib/groupVoting';
import { Vote, Copy, Check, Lock, Unlock, Sparkles } from 'lucide-react';

interface PlannerStopLike {
  placeId?: string;
  id?: string;
  placeName?: string;
  name?: string;
  placeName_mr?: string;
  category?: string;
  durationMinutes?: number;
}

interface PlannerGroupVotingPanelProps {
  tripTitle: string;
  stops: PlannerStopLike[];
  isMarathi?: boolean;
  onApplyWinners: (orderedWinningPlaceIds: string[]) => void;
}

interface OwnedPollCreds {
  token: string;
  ownerSecret: string;
}

export default function PlannerGroupVotingPanel({
  tripTitle,
  stops,
  isMarathi = false,
  onApplyWinners,
}: PlannerGroupVotingPanelProps) {
  const [creating, setCreating] = useState(false);
  const [creds, setCreds] = useState<OwnedPollCreds | null>(null);
  const [poll, setPoll] = useState<PublicPollView | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState('');

  const refreshPoll = useCallback(async (token: string) => {
    try {
      const res = await fetch(`/api/v1/planner/polls/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.poll) {
        setPoll(data.poll);
      }
    } catch {
      // Non-blocking poll refresh
    }
  }, []);

  useEffect(() => {
    if (!creds?.token || !poll?.isAcceptingVotes) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refreshPoll(creds.token);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [creds?.token, poll?.isAcceptingVotes, refreshPoll]);

  const handleCreatePoll = async () => {
    if (!stops || stops.length === 0) return;
    setCreating(true);
    setErrorMsg('');
    setAppliedNotice('');

    try {
      const normalizedStops = stops.slice(0, 20).map((s, idx) => ({
        placeId: String(s.placeId || s.id || `stop-${idx + 1}`),
        placeName: String(s.placeName || s.name || `Stop ${idx + 1}`),
        placeNameMr: s.placeName_mr ? String(s.placeName_mr) : undefined,
        category: s.category ? String(s.category) : undefined,
        durationMinutes: typeof s.durationMinutes === 'number' ? s.durationMinutes : undefined,
      }));

      const res = await fetch('/api/v1/planner/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: (tripTitle || 'Pune Group Trip').slice(0, 100),
          stops: normalizedStops,
          expiresInHours: 24 * 7,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.token || !data?.ownerSecret) {
        setErrorMsg(
          data?.error?.message ||
            (isMarathi ? 'मतदान लिंक तयार करता आली नाही.' : 'Could not create group poll.')
        );
      } else {
        const nextCreds = { token: data.token, ownerSecret: data.ownerSecret };
        setCreds(nextCreds);
        setPoll(data.poll);
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(
            `explore_pune_poll_owner_${data.token}`,
            data.ownerSecret
          );
        }
      }
    } catch {
      setErrorMsg(isMarathi ? 'नेटवर्क त्रुटी.' : 'Network error creating poll.');
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePollStatus = async () => {
    if (!creds || !poll) return;
    const nextStatus = poll.status === 'open' ? 'closed' : 'open';
    try {
      const res = await fetch(`/api/v1/planner/polls/${encodeURIComponent(creds.token)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerSecret: creds.ownerSecret,
          status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.poll) {
        setPoll(data.poll);
      }
    } catch {
      // ignore
    }
  };

  const handleApplyWinners = () => {
    if (!poll) return;
    const winners = poll.rankedStops.filter((s) => s.score >= 0);
    const chosen = winners.length > 0 ? winners : poll.rankedStops.slice(0, 1);
    onApplyWinners(chosen.map((s) => s.placeId));
    setAppliedNotice(
      isMarathi
        ? `${chosen.length} विजयी ठिकाणे सहल आराखड्यात लागू केली!`
        : `Applied ${chosen.length} top-voted stop(s) to your itinerary!`
    );
  };

  const shareUrl =
    creds && typeof window !== 'undefined'
      ? `${window.location.origin}/planner/vote/${creds.token}`
      : creds
      ? `https://explorepune-guide.vercel.app/planner/vote/${creds.token}`
      : '';

  const handleCopy = () => {
    if (!shareUrl || typeof navigator === 'undefined') return;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
      <div>
        <button
          type="button"
          onClick={handleCreatePoll}
          disabled={creating || stops.length === 0}
          className="btn outline"
          style={{
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            borderColor: '#0284c7',
            color: '#0284c7',
            cursor: creating ? 'not-allowed' : 'pointer',
          }}
        >
          <Vote size={15} />
          <span>
            {creating
              ? isMarathi
                ? 'तयार करत आहे…'
                : 'Creating Poll…'
              : isMarathi
              ? 'मतदानासाठी शेअर करा'
              : 'Share for Voting'}
          </span>
        </button>
      </div>

      {errorMsg && (
        <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#dc2626' }}>{errorMsg}</div>
      )}

      {creds && poll && (
        <div
          style={{
            borderRadius: 12,
            border: '1.5px solid var(--border, #cbd5e1)',
            background: 'var(--card, #ffffff)',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: '14px', color: 'var(--ink, #0f172a)' }}>
              {isMarathi
                ? `गट मतदान (${poll.voterCount} मते)`
                : `Group Trip Poll (${poll.voterCount} friend vote${poll.voterCount === 1 ? '' : 's'})`}
            </strong>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleCopy}
                className="btn outline"
                style={{ padding: '5px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? (isMarathi ? 'कॉपी झाले' : 'Copied Link') : isMarathi ? 'लिंक कॉपी करा' : 'Copy Vote Link'}</span>
              </button>

              <a
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                  `${isMarathi ? 'आपल्या पुणे सहलीसाठी मतदान करा!' : 'Vote on our Pune trip itinerary!'}\n${shareUrl}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="btn outline"
                style={{ padding: '5px 10px', fontSize: '12px', color: '#15803d' }}
              >
                <span>💬 {isMarathi ? 'WhatsApp' : 'WhatsApp'}</span>
              </a>

              <button
                type="button"
                onClick={handleTogglePollStatus}
                className="btn outline"
                style={{ padding: '5px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                {poll.status === 'open' ? <Lock size={13} /> : <Unlock size={13} />}
                <span>
                  {poll.status === 'open'
                    ? isMarathi
                      ? 'मतदान बंद करा'
                      : 'Close Poll'
                    : isMarathi
                    ? 'पुन्हा सुरू करा'
                    : 'Reopen Poll'}
                </span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {poll.rankedStops.map((s, idx) => (
              <div
                key={s.placeId}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '12.5px',
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: 'var(--bg, #f8fafc)',
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--ink, #0f172a)' }}>
                  #{idx + 1} {isMarathi ? s.placeNameMr || s.placeName : s.placeName}
                </span>
                <span style={{ fontWeight: 700, color: 'var(--muted, #475569)' }}>
                  ✓ {s.yesCount} · ? {s.maybeCount} · ✕ {s.noCount}
                </span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleApplyWinners}
              className="btn"
              style={{
                background: '#0284c7',
                color: '#ffffff',
                padding: '7px 14px',
                fontSize: '12.5px',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Sparkles size={14} />
              <span>{isMarathi ? 'विजयी ठिकाणे आराखड्यात लागू करा' : 'Apply Winners to Itinerary'}</span>
            </button>

            {appliedNotice && (
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#059669' }}>{appliedNotice}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
