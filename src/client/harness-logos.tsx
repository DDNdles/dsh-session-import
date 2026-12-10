import React, { useId, useMemo } from 'react';
import type { HarnessId } from '../core/types.js';

import antigravitySvg from './assets/logos/antigravity.svg';
import claudeCodeSvg from './assets/logos/claude-code.svg';
import codexSvg from './assets/logos/codex.svg';
import cursorSvg from './assets/logos/cursor.svg';
import hermesSvg from './assets/logos/hermes.svg';
import kimiCodeSvg from './assets/logos/kimi-code.svg';
import kiroSvg from './assets/logos/kiro.svg';
import opencodeSvg from './assets/logos/opencode.svg';
import piSvg from './assets/logos/pi.svg';
import qoderSvg from './assets/logos/qoder.svg';
import qodercnSvg from './assets/logos/qodercn.svg';
import workbuddyIntlSvg from './assets/logos/workbuddy-intl.svg';
import workbuddySvg from './assets/logos/workbuddy.svg';
import zcodeSvg from './assets/logos/zcode.svg';

export interface HarnessLogoProps {
  readonly id: HarnessId;
  readonly size?: number;
  readonly muted?: boolean;
  readonly className?: string;
}

interface ParsedSvgAsset {
  readonly viewBox: string;
  readonly fill?: string;
  readonly fillRule?: 'nonzero' | 'evenodd' | 'inherit';
  readonly innerHtml: string;
  readonly hasIds: boolean;
}

function parseSvgAsset(raw: string): ParsedSvgAsset {
  const openTagMatch = raw.match(/<svg\b([^>]*)>/i);
  const attrs = openTagMatch?.[1] ?? '';
  const viewBox = attrs.match(/\bviewBox="([^"]+)"/i)?.[1] ?? '0 0 24 24';
  const fill = attrs.match(/\bfill="([^"]+)"/i)?.[1];
  const rawFillRule = attrs.match(/\bfill-rule="([^"]+)"/i)?.[1];
  const fillRule =
    rawFillRule === 'evenodd' || rawFillRule === 'nonzero' || rawFillRule === 'inherit'
      ? rawFillRule
      : undefined;

  const innerHtml = raw
    .replace(/^[\s\S]*?<svg\b[^>]*>/i, '')
    .replace(/<\/svg>\s*$/i, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .trim();

  return {
    viewBox,
    fill,
    fillRule,
    innerHtml,
    hasIds: /\bid="[^"]+"/.test(innerHtml),
  };
}

function scopeSvgIds(innerHtml: string, prefix: string): string {
  return innerHtml
    .replace(/\bid="([^"]+)"/g, (_, id: string) => `id="${prefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id: string) => `url(#${prefix}-${id})`)
    .replace(/\b((?:xlink:)?href)="#([^"]+)"/g, (_, attr: string, id: string) => `${attr}="#${prefix}-${id}"`);
}

const OFFICIAL_LOGOS: Readonly<Record<HarnessId, ParsedSvgAsset>> = {
  codex: parseSvgAsset(codexSvg),
  zcode: parseSvgAsset(zcodeSvg),
  qoder: parseSvgAsset(qoderSvg),
  qodercn: parseSvgAsset(qodercnSvg),
  workbuddy: parseSvgAsset(workbuddySvg),
  'workbuddy-intl': parseSvgAsset(workbuddyIntlSvg),
  'claude-code': parseSvgAsset(claudeCodeSvg),
  pi: parseSvgAsset(piSvg),
  hermes: parseSvgAsset(hermesSvg),
  antigravity: parseSvgAsset(antigravitySvg),
  cursor: parseSvgAsset(cursorSvg),
  opencode: parseSvgAsset(opencodeSvg),
  kiro: parseSvgAsset(kiroSvg),
  'kimi-code': parseSvgAsset(kimiCodeSvg),
};

/**
 * Official brand SVG logos for all 14 supported AI coding harnesses.
 * Assets are bundled verbatim from official vendor SVGs / @lobehub/icons-static-svg
 * and scoped with React useId() per instance so gradients, clipPaths, and filters never collide.
 */
export function HarnessLogo({ id, size = 15, muted = false, className }: HarnessLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const asset = OFFICIAL_LOGOS[id];
  const cls = ['dsi-harness-logo', muted ? 'dsi-harness-logo--muted' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  const scopedHtml = useMemo(
    () => (asset.hasIds ? scopeSvgIds(asset.innerHtml, `dsi-${uid}`) : asset.innerHtml),
    [asset, uid],
  );

  return (
    <svg
      width={size}
      height={size}
      viewBox={asset.viewBox}
      fill={asset.fill}
      fillRule={asset.fillRule}
      className={cls}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: scopedHtml }}
    />
  );
}
