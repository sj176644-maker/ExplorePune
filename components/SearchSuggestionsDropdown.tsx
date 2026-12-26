'use client';
/* eslint-disable @next/next/no-img-element */

import React from 'react';
import Link from 'next/link';
import type { SearchablePlaceItem } from '@/lib/placeSearchSuggest';
import { MapPin } from 'lucide-react';

interface SearchSuggestionsDropdownProps {
  suggestions: SearchablePlaceItem[];
  activeIndex: number;
  isMr: boolean;
  onSelect?: (place: SearchablePlaceItem) => void;
  onClose?: () => void;
}

export default function SearchSuggestionsDropdown({
  suggestions,
  activeIndex,
  isMr,
  onSelect,
  onClose,
}: SearchSuggestionsDropdownProps) {
  if (!suggestions || suggestions.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label={isMr ? 'सुचवलेली ठिकाणे' : 'Suggested places'}
      style={{
        position: 'absolute',
        top: 'calc(100% + 6px)',
        left: 0,
        right: 0,
        zIndex: 60,
        background: 'var(--card, #ffffff)',
        border: '1px solid var(--line, #e2e8f0)',
        borderRadius: 12,
        boxShadow: '0 14px 32px -6px rgba(15, 23, 42, 0.16)',
        overflow: 'hidden',
        maxHeight: 340,
        overflowY: 'auto',
      }}
    >
      {suggestions.map((item, idx) => {
        const isActive = idx === activeIndex;
        const displayName = isMr ? item.name_mr || item.name : item.name;
        const catLabel = isMr
          ? item.category_name_mr || item.category_name || item.category || ''
          : item.category_name || item.category || item.category_slug || '';

        return (
          <Link
            key={item.slug || item.id || idx}
            href={`/places/${encodeURIComponent(item.slug)}`}
            role="option"
            aria-selected={isActive}
            onClick={(e) => {
              if (onSelect) {
                e.preventDefault();
                onSelect(item);
              }
              onClose?.();
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '9px 12px',
              textDecoration: 'none',
              background: isActive ? 'var(--surface-secondary, #f1f5f9)' : 'transparent',
              borderBottom:
                idx < suggestions.length - 1 ? '1px solid var(--line-light, #f1f5f9)' : 'none',
              transition: 'background 0.12s ease',
            }}
          >
            {item.image_url ? (
              <img
                src={item.image_url}
                alt={displayName}
                width={38}
                height={38}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  objectFit: 'cover',
                  flexShrink: 0,
                  background: 'var(--surface-secondary, #f1f5f9)',
                }}
              />
            ) : (
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'var(--surface-secondary, #f1f5f9)',
                  color: 'var(--primary, #065f46)',
                  flexShrink: 0,
                }}
              >
                <MapPin size={16} />
              </div>
            )}

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: 'var(--ink, #0f172a)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {displayName}
              </div>
              {catLabel && (
                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--muted, #64748b)',
                    textTransform: 'capitalize',
                  }}
                >
                  {catLabel}
                </div>
              )}
            </div>

            <span
              aria-hidden="true"
              style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary, #065f46)' }}
            >
              →
            </span>
          </Link>
        );
      })}
    </div>
  );
}
