'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useLanguage } from '@/lib/LanguageContext';
import type { PublicPollView, VoteChoice } from '@/lib/groupVoting';
import { Check, HelpCircle, X, Users, Clock, Trophy, RefreshCw, ArrowLeft } from 'lucide-react';

interface GroupVoteClientProps {
  token: string;
}

function getOrCreateVoterId(token: string): string {
  if (typeof window === 'undefined') return 'voter_ssr';
  const key = `explore_pune_voter_${token}`;
  const existing = window.localStorage.getItem(key);
  if (existing && /^[A-Za-z0-9_-]{8,64}$/.test(existing)) return existing;
  const arr = new Uint8Array(12);
  window.crypto.getRandomValues(arr);
  const generated =
    'v_' +
    Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  window.localStorage.setItem(key, generated);
  return generated;
}

export default function GroupVoteClient({ token }: GroupVoteClientProps) {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';

  const [poll, setPoll] = useState<PublicPollView | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [votes, setVotes] = useState<Record<string, VoteChoice>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState('');
  const [voterId, setVoterId] = useState('voter_init');

  useEffect(() => {
    setVoterId(getOrCreateVoterId(token));
    if (typeof window !== 'undefined') {
      const savedName = window.localStorage.getItem('explore_pune_voter_name');
      if (savedName) setDisplayName(savedName);
    }
  }, [token]);

  const fetchPoll = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/planner/polls/${encodeURIComponent(token)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.poll) {
        setErrorMsg(
          data?.error?.message ||
            (isMr ? 'हे मतदान सापडले नाही किंवा कालबाह्य झाले आहे.' : 'Poll not found or expired.')
        );
        setLoading(false);
        return;
      }
      setPoll(data.poll);
      setErrorMsg('');
      setLoading(false);
    } catch {
      setErrorMsg(isMr ? 'नेटवर्क त्रुटी. कृपया पुन्हा प्रयत्न करा.' : 'Network error. Please retry.');
      setLoading(false);
    }
  }, [token, isMr]);

  useEffect(() => {
    fetchPoll();
  }, [fetchPoll]);

  // Poll every 5 seconds while poll is open and tab is visible
  useEffect(() => {
    if (!poll?.isAcceptingVotes) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchPoll();
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [poll?.isAcceptingVotes, fetchPoll]);

  const handleSetChoice = (placeId: string, choice: VoteChoice) => {
    setVotes((prev) => ({ ...prev, [placeId]: choice }));
    setSubmittedNotice('');
  };

  const handleSubmitVote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poll?.isAcceptingVotes) return;

    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      setErrorMsg(isMr ? 'कृपया किमान २ अक्षरांचे नाव लिहा.' : 'Please enter a display name (at least 2 characters).');
      return;
    }

    if (Object.keys(votes).length === 0) {
      setErrorMsg(isMr ? 'कृपया किमान एका ठिकाणासाठी मत द्या.' : 'Please vote on at least one destination.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    setSubmittedNotice('');

    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('explore_pune_voter_name', cleanName);
      }
      const res = await fetch(`/api/v1/planner/polls/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName: cleanName,
          voterId,
          votes,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.poll) {
        setErrorMsg(data?.error?.message || (isMr ? 'मत नोंदवता आले नाही.' : 'Could not submit vote.'));
      } else {
        setPoll(data.poll);
        setSubmittedNotice(
          isMr
            ? 'तुमचे मत यशस्वीरित्या नोंदवले गेले! तुम्ही कधीही मत बदलू शकता.'
            : 'Your vote has been recorded! You can update your choices anytime while the poll is open.'
        );
      }
    } catch {
      setErrorMsg(isMr ? 'नेटवर्क त्रुटी.' : 'Network error submitting vote.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main
      style={{
        maxWidth: 820,
        margin: '0 auto',
        padding: '28px 16px 64px',
        minHeight: '70vh',
      }}
    >
      <div style={{ marginBottom: 16 }}>
        <Link
          href="/planner"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '13px',
            fontWeight: 700,
            color: 'var(--accent, #047857)',
            textDecoration: 'none',
          }}
        >
          <ArrowLeft size={15} />
          <span>{isMr ? 'ट्रिप प्लॅनरकडे परत जा' : 'Back to Trip Planner'}</span>
        </Link>
      </div>

      {loading ? (
        <div
          style={{
            padding: 32,
            borderRadius: 'var(--radius-md, 14px)',
            border: '1px solid var(--border, #e2e8f0)',
            background: 'var(--surface, #ffffff)',
            textAlign: 'center',
            color: 'var(--muted, #64748b)',
          }}
        >
          {isMr ? 'मतदान लोड होत आहे…' : 'Loading group trip poll…'}
        </div>
      ) : !poll ? (
        <div
          style={{
            padding: 28,
            borderRadius: 'var(--radius-md, 14px)',
            border: '1px solid #fecaca',
            background: '#fef2f2',
            color: '#991b1b',
          }}
        >
          <h1 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 800 }}>
            {isMr ? 'मतदान उपलब्ध नाही' : 'Poll Unavailable'}
          </h1>
          <p style={{ margin: 0, fontSize: '14px' }}>{errorMsg}</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Poll Header Card */}
          <section
            style={{
              padding: '20px 22px',
              borderRadius: 'var(--radius-md, 14px)',
              border: '1.5px solid var(--border, #e2e8f0)',
              background: 'var(--surface, #ffffff)',
              boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <span
                  style={{
                    display: 'inline-block',
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: poll.isAcceptingVotes ? '#dcfce7' : '#fee2e2',
                    color: poll.isAcceptingVotes ? '#166534' : '#991b1b',
                    marginBottom: 8,
                  }}
                >
                  {poll.isAcceptingVotes
                    ? isMr
                      ? 'मतदान सुरू आहे'
                      : 'Open for Voting'
                    : poll.isExpired
                    ? isMr
                      ? 'मुदत संपली'
                      : 'Expired'
                    : isMr
                    ? 'आयोज़कांनी बंद केले'
                    : 'Closed by Organizer'}
                </span>
                <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: 'var(--ink, #0f172a)' }}>
                  {poll.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={fetchPoll}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--border, #cbd5e1)',
                  background: 'var(--bg, #f8fafc)',
                  color: 'var(--ink-secondary, #334155)',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <RefreshCw size={13} />
                <span>{isMr ? 'ताजे करा' : 'Refresh'}</span>
              </button>
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 12, fontSize: '12.5px', color: 'var(--muted, #64748b)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Users size={14} />
                {isMr ? `${poll.voterCount} मित्रांनी मत दिले` : `${poll.voterCount} friend(s) voted`}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Clock size={14} />
                {isMr ? 'अंतिम तारीख:' : 'Expires:'}{' '}
                {new Date(poll.expiresAt).toLocaleDateString(isMr ? 'mr-IN' : 'en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </div>
          </section>

          {/* Voting Form (only while open) */}
          {poll.isAcceptingVotes && (
            <form
              onSubmit={handleSubmitVote}
              style={{
                padding: '20px 22px',
                borderRadius: 'var(--radius-md, 14px)',
                border: '1.5px solid var(--border, #e2e8f0)',
                background: 'var(--surface, #ffffff)',
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
            >
              <div>
                <label
                  htmlFor="voter-display-name"
                  style={{ display: 'block', fontSize: '13px', fontWeight: 700, marginBottom: 6, color: 'var(--ink, #0f172a)' }}
                >
                  {isMr ? 'तुमचे नाव (लॉगिनची गरज नाही)' : 'Your Display Name (no sign-in needed)'}
                </label>
                <input
                  id="voter-display-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={isMr ? 'उदा. रोहन / स्नेहा' : 'e.g. Rohan or Sneha'}
                  style={{
                    width: '100%',
                    maxWidth: 340,
                    padding: '9px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--border, #cbd5e1)',
                    background: 'var(--bg, #f8fafc)',
                    color: 'var(--ink, #0f172a)',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--ink, #0f172a)' }}>
                  {isMr ? 'प्रत्येक ठिकाणावर मत द्या:' : 'Vote on each stop:'}
                </div>

                {poll.stops.map((stop, idx) => {
                  const selected = votes[stop.placeId];
                  const label = isMr ? stop.placeNameMr || stop.placeName : stop.placeName;
                  return (
                    <div
                      key={stop.placeId}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 10,
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: '1px solid var(--border, #e2e8f0)',
                        background: 'var(--bg, #f8fafc)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--ink, #0f172a)' }}>
                          {idx + 1}. {label}
                        </div>
                        {stop.category && (
                          <div style={{ fontSize: '11.5px', color: 'var(--muted, #64748b)' }}>
                            {stop.category}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => handleSetChoice(stop.placeId, 'yes')}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '6px 11px',
                            borderRadius: 8,
                            fontSize: '12px',
                            fontWeight: 700,
                            border: '1px solid',
                            borderColor: selected === 'yes' ? '#059669' : 'var(--border, #cbd5e1)',
                            background: selected === 'yes' ? '#059669' : 'var(--surface, #ffffff)',
                            color: selected === 'yes' ? '#ffffff' : 'var(--ink-secondary, #334155)',
                            cursor: 'pointer',
                          }}
                        >
                          <Check size={13} />
                          <span>{isMr ? 'होय' : 'Yes'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetChoice(stop.placeId, 'maybe')}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '6px 11px',
                            borderRadius: 8,
                            fontSize: '12px',
                            fontWeight: 700,
                            border: '1px solid',
                            borderColor: selected === 'maybe' ? '#d97706' : 'var(--border, #cbd5e1)',
                            background: selected === 'maybe' ? '#d97706' : 'var(--surface, #ffffff)',
                            color: selected === 'maybe' ? '#ffffff' : 'var(--ink-secondary, #334155)',
                            cursor: 'pointer',
                          }}
                        >
                          <HelpCircle size={13} />
                          <span>{isMr ? 'कदाचित' : 'Maybe'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSetChoice(stop.placeId, 'no')}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '6px 11px',
                            borderRadius: 8,
                            fontSize: '12px',
                            fontWeight: 700,
                            border: '1px solid',
                            borderColor: selected === 'no' ? '#e11d48' : 'var(--border, #cbd5e1)',
                            background: selected === 'no' ? '#e11d48' : 'var(--surface, #ffffff)',
                            color: selected === 'no' ? '#ffffff' : 'var(--ink-secondary, #334155)',
                            cursor: 'pointer',
                          }}
                        >
                          <X size={13} />
                          <span>{isMr ? 'नाही' : 'No'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {errorMsg && (
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#dc2626' }}>{errorMsg}</div>
              )}
              {submittedNotice && (
                <div style={{ fontSize: '13px', fontWeight: 600, color: '#059669' }}>{submittedNotice}</div>
              )}

              <div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn"
                  style={{
                    background: '#047857',
                    color: '#ffffff',
                    padding: '10px 20px',
                    fontSize: '14px',
                    fontWeight: 800,
                    borderRadius: 10,
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting
                    ? isMr
                      ? 'नोंदवत आहे…'
                      : 'Submitting…'
                    : isMr
                    ? 'मत नोंदवा'
                    : 'Submit My Votes'}
                </button>
              </div>
            </form>
          )}

          {/* Ranked Results Card */}
          <section
            style={{
              padding: '20px 22px',
              borderRadius: 'var(--radius-md, 14px)',
              border: '1.5px solid var(--border, #e2e8f0)',
              background: 'var(--surface, #ffffff)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Trophy size={18} style={{ color: '#d97706' }} />
              <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: 'var(--ink, #0f172a)' }}>
                {isMr ? 'थेट क्रमवारी निकाल' : 'Live Ranked Results'}
              </h2>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {poll.rankedStops.map((stop, idx) => (
                <div
                  key={stop.placeId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border, #e2e8f0)',
                    background: idx === 0 && stop.score > 0 ? 'rgba(4, 120, 87, 0.06)' : 'var(--bg, #f8fafc)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '14px', color: 'var(--ink, #0f172a)' }}>
                    #{idx + 1} {isMr ? stop.placeNameMr || stop.placeName : stop.placeName}
                  </div>
                  <div style={{ display: 'flex', gap: 10, fontSize: '12px', fontWeight: 700 }}>
                    <span style={{ color: '#059669' }}>✓ {stop.yesCount}</span>
                    <span style={{ color: '#d97706' }}>? {stop.maybeCount}</span>
                    <span style={{ color: '#e11d48' }}>✕ {stop.noCount}</span>
                    <span style={{ color: 'var(--muted, #64748b)' }}>
                      ({isMr ? 'गुण' : 'Score'}: {stop.score})
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
