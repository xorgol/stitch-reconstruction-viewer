/**
 * Pure-JS WCAG 2.1 contrast and HTML/CSS structural accessibility audit utilities.
 * Zero external dependencies.
 */

export const ThemeVariant = Object.freeze({
  DARK: 'dark',
  LIGHT: 'light'
});

export const WcagThreshold = Object.freeze({
  AA_NORMAL: 4.5,
  AA_LARGE: 3.0,
  AAA_NORMAL: 7.0
});

const SRGB_LINEAR_THRESHOLD = 0.03928;
const SRGB_LOW_DIVISOR = 12.92;
const SRGB_OFFSET = 0.055;
const SRGB_SCALE = 1.055;
const SRGB_GAMMA = 2.4;
const LUMINANCE_OFFSET = 0.05;

function stripCssComments(cssText) {
  return cssText.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Parses a CSS color string (`#rgb`, `#rrggbb`, `rgb(...)`, `rgba(...)`) into RGBA [0..255, alpha 0..1].
 */
export function parseCssColor(rawValue) {
  if (typeof rawValue !== 'string') {
    throw new Error(`Invalid CSS color value: ${rawValue}`);
  }

  const trimmed = rawValue.trim().toLowerCase();

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1
      };
    }
    if (hex.length === 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1
      };
    }
  }

  const rgbMatch = trimmed.match(/^rgba?\(\s*([^)]+)\s*\)$/);
  if (rgbMatch) {
    const parts = rgbMatch[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length >= 3) {
      return {
        r: Number(parts[0]),
        g: Number(parts[1]),
        b: Number(parts[2]),
        a: parts[3] != null ? Number(parts[3]) : 1
      };
    }
  }

  throw new Error(`Unsupported CSS color format: "${rawValue}"`);
}

/**
 * Alpha-composites a semi-transparent foreground RGBA color over a background color.
 */
export function compositeColor(fgInput, bgInput) {
  const fg = typeof fgInput === 'string' ? parseCssColor(fgInput) : fgInput;
  const bg = typeof bgInput === 'string' ? parseCssColor(bgInput) : bgInput;
  const alpha = Math.max(0, Math.min(1, fg.a));

  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1
  };
}

function relativeLuminance(rgb) {
  const channel = val => {
    const norm = val / 255;
    return norm <= SRGB_LINEAR_THRESHOLD
      ? norm / SRGB_LOW_DIVISOR
      : Math.pow((norm + SRGB_OFFSET) / SRGB_SCALE, SRGB_GAMMA);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/**
 * Computes exact WCAG 2.1 contrast ratio between foreground and background CSS colors.
 */
export function computeContrastRatio(fgColor, bgColor) {
  const bgParsed = typeof bgColor === 'string' ? parseCssColor(bgColor) : bgColor;
  const fgParsed = typeof fgColor === 'string' ? parseCssColor(fgColor) : fgColor;
  const resolvedFg = fgParsed.a < 1 ? compositeColor(fgParsed, bgParsed) : fgParsed;

  const l1 = relativeLuminance(resolvedFg);
  const l2 = relativeLuminance(bgParsed);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + LUMINANCE_OFFSET) / (darker + LUMINANCE_OFFSET);
}

/**
 * Extracts CSS custom properties from `:root` and overlays `[data-theme="light"]` when requested.
 */
export function parseThemeVariables(stylesCssText, themeVariant = ThemeVariant.DARK) {
  const clean = stripCssComments(stylesCssText);
  const vars = {};

  const parseBlockVars = selectorPattern => {
    const match = clean.match(selectorPattern);
    if (!match) {
      return;
    }
    const decls = match[1].split(';');
    for (const decl of decls) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx === -1) {
        continue;
      }
      const key = decl.slice(0, colonIdx).trim();
      const val = decl.slice(colonIdx + 1).trim();
      if (key.startsWith('--') && val) {
        vars[key] = val;
      }
    }
  };

  parseBlockVars(/:root\s*\{([\s\S]*?)\}/);
  if (themeVariant === ThemeVariant.LIGHT) {
    parseBlockVars(/:root\[data-theme="light"\]\s*\{([\s\S]*?)\}/);
  }

  return vars;
}

/**
 * Resolves `var(--name)` tokens inside a CSS value string using a theme variable map.
 */
export function resolveCssValue(rawValue, vars) {
  let resolved = rawValue.trim();
  for (let pass = 0; pass < 4; pass++) {
    const next = resolved.replace(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g, (_, name) => vars[name] || '');
    if (next === resolved) {
      break;
    }
    resolved = next;
  }
  return resolved.trim();
}

/**
 * Collects top-level CSS declarations for any exact selector (skipping `@media` override blocks).
 */
export function extractRuleDeclarations(cssText, selectorText) {
  const clean = stripCssComments(cssText);
  const declarations = {};
  let cursor = 0;

  while (cursor < clean.length) {
    const openIdx = clean.indexOf('{', cursor);
    if (openIdx === -1) {
      break;
    }

    const preamble = clean.slice(cursor, openIdx).trim();

    // Walk balanced braces so nested `@media` blocks are skipped cleanly as one unit.
    let depth = 1;
    let closeIdx = openIdx + 1;
    while (closeIdx < clean.length && depth > 0) {
      const ch = clean[closeIdx];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      closeIdx++;
    }

    const body = clean.slice(openIdx + 1, closeIdx - 1);
    cursor = closeIdx;

    if (!preamble || preamble.startsWith('@')) {
      continue;
    }

    const selectors = preamble.split(',').map(s => s.trim().replace(/\s+/g, ' '));
    const normalizedTarget = selectorText.trim().replace(/\s+/g, ' ');
    if (!selectors.includes(normalizedTarget)) {
      continue;
    }

    for (const decl of body.split(';')) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx === -1) {
        continue;
      }
      const prop = decl.slice(0, colonIdx).trim();
      const val = decl.slice(colonIdx + 1).trim();
      if (prop && val) {
        declarations[prop] = val;
      }
    }
  }

  return declarations;
}

function getAttr(attrString, attrName) {
  const quoted = attrString.match(new RegExp(`\\b${attrName}\\s*=\\s*"([^"]*)"`, 'i'));
  if (quoted) {
    return quoted[1];
  }
  const single = attrString.match(new RegExp(`\\b${attrName}\\s*=\\s*'([^']*)'`, 'i'));
  return single ? single[1] : null;
}

function stripTags(htmlSnippet) {
  return htmlSnippet.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Audits static HTML structure for landmarks, heading hierarchy, form labels, button names,
 * SVG accessibility attributes, skip links, viewport zoom allowance, and positive tabindex.
 */
export function auditHtmlDocument(htmlText, pageName) {
  const violations = [];

  const htmlTagMatch = htmlText.match(/<html\b([^>]*)>/i);
  const lang = htmlTagMatch ? getAttr(htmlTagMatch[1], 'lang') : null;
  if (!lang || !lang.trim()) {
    violations.push(`${pageName}: <html> is missing a non-empty lang attribute.`);
  }

  const titleMatch = htmlText.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch || !titleMatch[1].trim()) {
    violations.push(`${pageName}: missing non-empty <title>.`);
  }

  const viewportMatch = htmlText.match(/<meta\b[^>]*name=["']viewport["'][^>]*>/i);
  if (!viewportMatch) {
    violations.push(`${pageName}: missing viewport <meta> tag.`);
  } else {
    const content = getAttr(viewportMatch[0], 'content') || '';
    if (/user-scalable\s*=\s*no/i.test(content) || /maximum-scale\s*=\s*1(\.0+)?(?:\s*,|$)/i.test(content)) {
      violations.push(`${pageName}: viewport meta disables pinch zoom (${content}).`);
    }
  }

  const skipMatch = htmlText.match(/<a\b([^>]*class=["'][^"']*skip-link[^"']*["'][^>]*)>/i);
  if (!skipMatch) {
    violations.push(`${pageName}: missing .skip-link anchor.`);
  } else {
    const href = getAttr(skipMatch[1], 'href') || '';
    if (href.startsWith('#') && href.length > 1) {
      const targetId = href.slice(1);
      const targetTag = htmlText.match(new RegExp(`<[^>]*\\bid=["']${targetId}["'][^>]*>`, 'i'));
      if (!targetTag) {
        violations.push(`${pageName}: skip link target #${targetId} does not exist.`);
      } else if (!/tabindex=["']-1["']/i.test(targetTag[0])) {
        violations.push(`${pageName}: skip link target #${targetId} should set tabindex="-1".`);
      }
    }
  }

  for (const landmark of ['header', 'main', 'aside']) {
    if (!new RegExp(`<${landmark}\\b`, 'i').test(htmlText)) {
      violations.push(`${pageName}: missing <${landmark}> landmark.`);
    }
  }

  const headings = [...htmlText.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)];
  const h1Count = headings.filter(m => Number(m[1]) === 1).length;
  if (h1Count !== 1) {
    violations.push(`${pageName}: expected exactly 1 <h1> heading, found ${h1Count}.`);
  }

  let prevLevel = 0;
  for (const match of headings) {
    const level = Number(match[1]);
    if (prevLevel > 0 && level > prevLevel + 1) {
      violations.push(`${pageName}: heading level skipped from <h${prevLevel}> to <h${level}>.`);
    }
    prevLevel = level;
  }

  // Gather all explicit <label for="..."> targets.
  const labelForIds = new Set();
  for (const m of htmlText.matchAll(/<label\b([^>]*)>/gi)) {
    const forId = getAttr(m[1], 'for');
    if (forId) {
      labelForIds.add(forId);
    }
  }

  const labelBlocks = [...htmlText.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/gi)].map(m => m[0]);

  for (const controlMatch of htmlText.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)) {
    const tag = controlMatch[1].toLowerCase();
    const attrs = controlMatch[2];
    const type = getAttr(attrs, 'type');
    if (tag === 'input' && type && type.toLowerCase() === 'hidden') {
      continue;
    }

    const id = getAttr(attrs, 'id');
    const ariaLabel = getAttr(attrs, 'aria-label');
    const ariaLabelledBy = getAttr(attrs, 'aria-labelledby');
    const hasForLabel = Boolean(id && labelForIds.has(id));
    const hasWrappingLabel = labelBlocks.some(block => block.includes(controlMatch[0]));

    if (!ariaLabel && !ariaLabelledBy && !hasForLabel && !hasWrappingLabel) {
      violations.push(`${pageName}: <${tag}${id ? ` id="${id}"` : ''}> is missing an accessible label.`);
    }
  }

  for (const btnMatch of htmlText.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const attrs = btnMatch[1];
    const ariaLabel = getAttr(attrs, 'aria-label');
    const ariaLabelledBy = getAttr(attrs, 'aria-labelledby');
    const text = stripTags(btnMatch[2]);
    if (!text && !ariaLabel && !ariaLabelledBy) {
      const id = getAttr(attrs, 'id');
      violations.push(`${pageName}: <button${id ? ` id="${id}"` : ''}> has no accessible text or aria-label.`);
    }
  }

  for (const svgMatch of htmlText.matchAll(/<svg\b([^>]*)>/gi)) {
    const attrs = svgMatch[1];
    const isHidden = getAttr(attrs, 'aria-hidden') === 'true';
    const hasImgRole = getAttr(attrs, 'role') === 'img';
    const hasLabel = Boolean(getAttr(attrs, 'aria-label') || getAttr(attrs, 'aria-labelledby'));
    if (!isHidden && !(hasImgRole && hasLabel)) {
      violations.push(`${pageName}: <svg> must be aria-hidden="true" or have role="img" with an accessible label.`);
    }
  }

  for (const tabMatch of htmlText.matchAll(/\btabindex\s*=\s*["']?(-?\d+)["']?/gi)) {
    if (Number(tabMatch[1]) > 0) {
      violations.push(`${pageName}: avoid positive tabindex="${tabMatch[1]}".`);
    }
  }

  return violations;
}
