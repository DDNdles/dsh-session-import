import React, { useId } from 'react';
import type { HarnessId } from '../core/types.js';

export interface HarnessLogoProps {
  readonly id: HarnessId;
  readonly size?: number;
  readonly muted?: boolean;
  readonly className?: string;
}

/**
 * Crisp 24x24 brand SVG marks for all 14 supported AI coding harnesses.
 * Designed for legibility at 13px–16px in both light and dark DSH themes.
 */
export function HarnessLogo({ id, size = 15, muted = false, className }: HarnessLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const cls = ['dsi-harness-logo', muted ? 'dsi-harness-logo--muted' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    className: cls,
    'aria-hidden': true as const,
  };

  switch (id) {
    case 'codex':
      // OpenAI hexagonal blossom knot in Codex emerald
      return (
        <svg {...common}>
          <path
            d="M21.46 10.02a5.5 5.5 0 0 0-.47-4.52 5.58 5.58 0 0 0-6.01-2.67A5.5 5.5 0 0 0 10.83 1a5.58 5.58 0 0 0-5.32 3.87 5.5 5.5 0 0 0-3.68 2.66 5.58 5.58 0 0 0 .69 6.55 5.5 5.5 0 0 0 .47 4.52 5.58 5.58 0 0 0 6.01 2.67A5.5 5.5 0 0 0 13.17 23a5.58 5.58 0 0 0 5.32-3.87 5.5 5.5 0 0 0 3.68-2.66 5.58 5.58 0 0 0-.71-6.45ZM13.17 21.5a4.1 4.1 0 0 1-2.64-.96l.13-.07 4.38-2.53a.72.72 0 0 0 .36-.62v-6.18l1.85 1.07a.07.07 0 0 1 .04.05v5.12a4.13 4.13 0 0 1-4.12 4.12ZM4.3 17.7a4.1 4.1 0 0 1-.49-2.76l.13.08 4.38 2.53a.72.72 0 0 0 .72 0l5.35-3.09v2.14a.07.07 0 0 1-.03.06l-4.43 2.56A4.13 4.13 0 0 1 4.3 17.7Zm-1.16-9.55a4.1 4.1 0 0 1 2.15-1.81v5.21a.72.72 0 0 0 .36.62l5.35 3.09-1.85 1.07a.07.07 0 0 1-.07 0L4.65 13.77a4.13 4.13 0 0 1-1.51-5.62Zm15.22 3.54-5.35-3.09 1.85-1.07a.07.07 0 0 1 .07 0l4.43 2.56a4.12 4.12 0 0 1-.64 7.43v-5.21a.72.72 0 0 0-.36-.62Zm1.84-2.77-.13-.08-4.38-2.53a.72.72 0 0 0-.72 0L9.62 9.4V7.26a.07.07 0 0 1 .03-.06l4.43-2.56a4.12 4.12 0 0 1 6.12 4.28ZM8.62 12.7l-1.85-1.07a.07.07 0 0 1-.04-.05V6.46a4.12 4.12 0 0 1 6.76-3.16l-.13.07-4.38 2.53a.72.72 0 0 0-.36.62v6.18Zm1-2.16L12 9.16l2.38 1.38v2.75L12 14.67l-2.38-1.38v-2.75Z"
            fill="#10A37F"
          />
        </svg>
      );

    case 'zcode':
      // ZCode electric-blue geometric Z emblem
      return (
        <svg {...common}>
          <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#2563EB" />
          <path
            d="M7.2 7.5h9.6L9.1 16.5h7.7"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="16.8" cy="12" r="1.35" fill="#93C5FD" />
        </svg>
      );

    case 'qoder':
      // Qoder geometric emerald Q mark
      return (
        <svg {...common}>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#0F172A" />
          <circle cx="11.5" cy="11.5" r="5.2" stroke="#22C55E" strokeWidth="2.3" />
          <path d="M14.8 14.8L18.2 18.2" stroke="#4ADE80" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'qodercn':
      // Qoder CN mark with distinct indigo ring & CN corner accent
      return (
        <svg {...common}>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#1E1B4B" />
          <circle cx="11.4" cy="11.6" r="5" stroke="#34D399" strokeWidth="2.2" />
          <path d="M14.6 14.8L17.9 18.1" stroke="#6EE7B7" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="18.2" cy="5.8" r="2.1" fill="#F43F5E" />
        </svg>
      );

    case 'workbuddy':
      // Tencent WorkBuddy friendly agent visor mark in Tencent blue
      return (
        <svg {...common}>
          <rect x="2" y="3" width="20" height="18" rx="6" fill="#006EFF" />
          <rect x="5.5" y="7.5" width="13" height="7.5" rx="3.75" fill="#FFFFFF" />
          <circle cx="9.6" cy="11.2" r="1.4" fill="#006EFF" />
          <circle cx="14.4" cy="11.2" r="1.4" fill="#006EFF" />
          <path d="M9.8 17.3c1.3.9 3.1.9 4.4 0" stroke="#BAE6FD" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'workbuddy-intl':
      // WorkBuddy AI (Overseas) cyan-indigo mark with 4-point AI sparkle
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`wbai-${uid}`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>
          <rect x="2" y="3" width="19" height="18" rx="6" fill={`url(#wbai-${uid})`} />
          <rect x="5.2" y="8" width="11.6" height="6.8" rx="3.4" fill="#FFFFFF" />
          <circle cx="9" cy="11.4" r="1.25" fill="#0284C7" />
          <circle cx="13.2" cy="11.4" r="1.25" fill="#0284C7" />
          <path
            d="M19.2 1.8l.85 2.15 2.15.85-2.15.85-.85 2.15-.85-2.15-2.15-.85 2.15-.85.85-2.15Z"
            fill="#38BDF8"
          />
        </svg>
      );

    case 'claude-code':
      // Anthropic Claude 12-spoke starburst in terracotta
      return (
        <svg {...common}>
          <g stroke="#D97757" strokeWidth="2.05" strokeLinecap="round">
            <line x1="12" y1="2.4" x2="12" y2="8.4" />
            <line x1="12" y1="15.6" x2="12" y2="21.6" />
            <line x1="2.4" y1="12" x2="8.4" y2="12" />
            <line x1="15.6" y1="12" x2="21.6" y2="12" />
            <line x1="5.2" y1="5.2" x2="9.45" y2="9.45" />
            <line x1="14.55" y1="14.55" x2="18.8" y2="18.8" />
            <line x1="18.8" y1="5.2" x2="14.55" y2="9.45" />
            <line x1="9.45" y1="14.55" x2="5.2" y2="18.8" />
          </g>
          <circle cx="12" cy="12" r="2.2" fill="#D97757" />
        </svg>
      );

    case 'pi':
      // Pi Coding Agent crisp mathematical pi symbol
      return (
        <svg {...common}>
          <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#7C3AED" />
          <path
            d="M6.4 8.4h11.2M9.4 8.4v8.2M14.8 8.4v6.6c0 1 .6 1.6 1.5 1.6h.8"
            stroke="#FFFFFF"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'hermes':
      // Hermes Agent winged emblem in amber gold
      return (
        <svg {...common}>
          <path
            d="M2.5 8.2c3.2-.2 5.8 1.2 7.2 3.3H6.2c-1.8 0-3.1-1.3-3.7-3.3Zm19 0c-3.2-.2-5.8 1.2-7.2 3.3h3.5c1.8 0 3.1-1.3 3.7-3.3Z"
            fill="#F59E0B"
          />
          <path
            d="M4.8 12.6c2.1 0 3.9.9 5 2.4H7.2c-1.1 0-2-.9-2.4-2.4Zm14.4 0c-2.1 0-3.9.9-5 2.4h2.6c1.1 0 2-.9 2.4-2.4Z"
            fill="#FBBF24"
          />
          <path d="M12 4.5v15" stroke="#D97706" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="12" cy="5" r="2" fill="#F59E0B" />
        </svg>
      );

    case 'antigravity':
      // Google Antigravity floating arched ribbon A
      return (
        <svg {...common}>
          <defs>
            <linearGradient id={`ag-${uid}`} x1="4" y1="19" x2="20" y2="5" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="45%" stopColor="#34A853" />
              <stop offset="75%" stopColor="#FBBC05" />
              <stop offset="100%" stopColor="#EA4335" />
            </linearGradient>
          </defs>
          <path
            d="M4.2 18.8C7.1 10.6 9.5 4.2 12 4.2s4.9 6.4 7.8 14.6c.4 1.1-.6 1.7-1.5 1-2.1-1.7-4.1-3-6.3-3s-4.2 1.3-6.3 3c-.9.7-1.9.1-1.5-1Z"
            fill={`url(#ag-${uid})`}
          />
        </svg>
      );

    case 'cursor':
      // Cursor 3D isometric faceted cube
      return (
        <svg {...common}>
          <polygon points="12,2.2 20.6,7.1 12,12 3.4,7.1" fill="#94A3B8" />
          <polygon points="12,12 20.6,7.1 20.6,16.9 12,21.8" fill="#334155" />
          <polygon points="12,12 3.4,7.1 3.4,16.9 12,21.8" fill="#64748B" />
          <polygon points="12,6.4 16.8,9.2 12,12 7.2,9.2" fill="#F8FAFC" />
        </svg>
      );

    case 'opencode':
      // OpenCode nested geometric square frame
      return (
        <svg {...common}>
          <rect
            x="3.2"
            y="3.2"
            width="17.6"
            height="17.6"
            rx="3.2"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <rect x="8.2" y="8.2" width="7.6" height="7.6" rx="1.2" fill="#14B8A6" />
        </svg>
      );

    case 'kiro':
      // AWS Kiro spirit/ghost silhouette in Kiro violet
      return (
        <svg {...common}>
          <path
            d="M12 2.6c-4.5 0-7.8 3.3-7.8 7.9v8.4c0 .8.9 1.3 1.6.8l2.2-1.6c.5-.4 1.2-.4 1.7 0l1.5 1.1c.5.4 1.2.4 1.7 0l1.5-1.1c.5-.4 1.2-.4 1.7 0l2.2 1.6c.7.5 1.6 0 1.6-.8v-8.4c0-4.6-3.4-7.9-7.9-7.9Z"
            fill="#7C3AED"
          />
          <circle cx="9.6" cy="10.4" r="1.35" fill="#FFFFFF" />
          <circle cx="14.4" cy="10.4" r="1.35" fill="#FFFFFF" />
        </svg>
      );

    case 'kimi-code':
      // Moonshot Kimi stylized K with pink orbit dot
      return (
        <svg {...common}>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#18181B" />
          <path
            d="M8.2 7v10M8.6 12.2L14.8 7M10.8 11.4L15.4 17"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="16.4" cy="7.3" r="1.7" fill="#EC4899" />
        </svg>
      );
  }
}
