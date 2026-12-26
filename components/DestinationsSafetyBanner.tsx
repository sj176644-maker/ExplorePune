'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/lib/LanguageContext';
import { Calendar, ShieldAlert, PhoneCall, ArrowRight } from 'lucide-react';

export default function DestinationsSafetyBanner() {
  const { lang } = useLanguage();
  const isMr = lang === 'mr';

  return (
    <section
      aria-label={isMr ? 'पावसाळा व घाट सुरक्षा दिनदर्शिका' : 'Monsoon & Ghat Safety Calendar'}
      style={{
        maxWidth: 1200,
        margin: '24px auto 8px',
        padding: '0 20px',
      }}
    >
      <div
        style={{
          borderRadius: 'var(--radius-md, 16px)',
          border: '1.5px solid var(--border, #e2e8f0)',
          background: 'var(--surface, #ffffff)',
          padding: '20px 24px',
          boxShadow: '0 2px 12px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 18,
        }}
      >
        <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 10px',
                borderRadius: 999,
                background: 'rgba(2, 132, 199, 0.1)',
                color: '#0284c7',
                fontSize: '11.5px',
                fontWeight: 800,
              }}
            >
              <Calendar size={13} />
              <span>{isMr ? 'पावसाळा व घाट सुरक्षा दिनदर्शिका' : 'Monsoon & Ghat Safety Calendar'}</span>
            </span>

            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 9px',
                borderRadius: 999,
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: '11px',
                fontWeight: 800,
              }}
            >
              <PhoneCall size={11} />
              <span>{isMr ? 'आपत्कालीन मदत: ११२' : 'Helpline: 112'}</span>
            </span>
          </div>

          <h2 style={{ margin: 0, fontSize: '19px', fontWeight: 800, color: 'var(--ink, #0f172a)' }}>
            {isMr
              ? 'प्रवासापूर्वी हवामान, घाट बंद व अपेक्षित गर्दी तपासा'
              : 'Check Ghat Advisories, Weather & Best Weekend Spots Before You Go'}
          </h2>

          <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--ink-secondary, #475569)', lineHeight: 1.55 }}>
            {isMr
              ? 'Open-Meteo अंदाज, अधिकृत जिल्हा/वनविभाग सूचना आणि वीकेंडसाठी प्रमाणित ठिकाणांची क्रमवारी एकाच ठिकाणी पहा.'
              : 'View reviewed district & forest advisories, Open-Meteo rainfall forecasts, expected crowd estimates, and source-verified weekend picks.'}
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2, fontSize: '11px', fontWeight: 700 }}>
            <span style={{ padding: '2px 8px', borderRadius: 999, background: '#fee2e2', color: '#991b1b' }}>
              {isMr ? 'बंद (Closed)' : 'Closed'}
            </span>
            <span style={{ padding: '2px 8px', borderRadius: 999, background: '#fef3c7', color: '#92400e' }}>
              {isMr ? 'सावधगिरी (Caution)' : 'Caution'}
            </span>
            <span style={{ padding: '2px 8px', borderRadius: 999, background: '#e0f2fe', color: '#075985' }}>
              {isMr ? 'ज्ञात सूचना नाही' : 'No known advisory'}
            </span>
            <span style={{ padding: '2px 8px', borderRadius: 999, background: '#f1f5f9', color: '#475569' }}>
              {isMr ? 'प्रमाणित नाही' : 'Not verified'}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <Link
            href="/calendar"
            className="btn"
            style={{
              background: '#0284c7',
              color: '#ffffff',
              padding: '10px 18px',
              borderRadius: 10,
              fontSize: '13.5px',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              textDecoration: 'none',
            }}
          >
            <ShieldAlert size={16} />
            <span>{isMr ? 'सुरक्षा दिनदर्शिका उघडा' : 'Open Safety Calendar'}</span>
            <ArrowRight size={15} />
          </Link>
        </div>
      </div>
    </section>
  );
}
