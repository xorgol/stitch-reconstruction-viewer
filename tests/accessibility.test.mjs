import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  ThemeVariant,
  WcagThreshold,
  auditHtmlDocument,
  compositeColor,
  computeContrastRatio,
  extractRuleDeclarations,
  parseCssColor,
  parseThemeVariables,
  resolveCssValue
} from './a11y-helpers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

async function readRepoFile(relativePath) {
  return fs.readFile(path.join(ROOT_DIR, relativePath), 'utf8');
}

function getEffectiveDeclarations(cssText, selectorText, themeVariant) {
  const base = extractRuleDeclarations(cssText, selectorText);
  if (themeVariant !== ThemeVariant.LIGHT) {
    return base;
  }
  const lightOverride = extractRuleDeclarations(cssText, `:root[data-theme="light"] ${selectorText}`);
  return { ...base, ...lightOverride };
}

function resolveColorOver(rawFg, rawBg, fallbackSurface, vars) {
  const resolvedSurface = parseCssColor(resolveCssValue(fallbackSurface, vars));
  const bgText = resolveCssValue(rawBg, vars);
  const parsedBg = parseCssColor(bgText);
  const opaqueBg = parsedBg.a < 1 ? compositeColor(parsedBg, resolvedSurface) : parsedBg;
  const parsedFg = parseCssColor(resolveCssValue(rawFg, vars));
  return { fg: parsedFg, bg: opaqueBg };
}

function assertAaContrast(label, fgRaw, bgRaw, surfaceRaw, vars, minRatio = WcagThreshold.AA_NORMAL) {
  const { fg, bg } = resolveColorOver(fgRaw, bgRaw, surfaceRaw, vars);
  const actual = computeContrastRatio(fg, bg);
  assert.ok(
    actual >= minRatio,
    `${label}: contrast ${actual.toFixed(2)}:1 is below WCAG AA ${minRatio}:1 (fg=${fgRaw}, bg=${bgRaw})`
  );
}

test('WCAG contrast calculation catches failing #059669 white button and validates fixed #047857', () => {
  assert.equal(Math.round(computeContrastRatio('#ffffff', '#000000')), 21);
  assert.ok(computeContrastRatio('#ffffff', '#059669') < WcagThreshold.AA_NORMAL);
  assert.ok(computeContrastRatio('#ffffff', '#047857') >= WcagThreshold.AA_NORMAL);
  assert.ok(computeContrastRatio('#ffffff', '#b45309') >= WcagThreshold.AA_NORMAL);
});

test('index.html passes structural and landmark accessibility audit', async () => {
  const html = await readRepoFile('index.html');
  const violations = auditHtmlDocument(html, 'index.html');
  assert.deepEqual(violations, []);
});

test('tutorial.html passes structural and landmark accessibility audit', async () => {
  const html = await readRepoFile('tutorial.html');
  const violations = auditHtmlDocument(html, 'tutorial.html');
  assert.deepEqual(violations, []);
});

test('styles.css defines focus-visible outlines and reduced-motion rules', async () => {
  const stylesCss = await readRepoFile('styles.css');
  assert.ok(/:focus-visible/.test(stylesCss), 'Expected :focus-visible outline styles');
  assert.ok(/prefers-reduced-motion:\s*reduce/.test(stylesCss), 'Expected prefers-reduced-motion media query');
});

test('all live Dark UI theme CSS color pairs pass WCAG 2.1 AA (>= 4.5:1)', async () => {
  const stylesCss = await readRepoFile('styles.css');
  const tutorialCss = await readRepoFile('apps/tutorial/tutorial.css');
  const combinedCss = `${stylesCss}\n${tutorialCss}`;
  const vars = parseThemeVariables(stylesCss, ThemeVariant.DARK);

  const dockBg = extractRuleDeclarations(stylesCss, '.transport').background;

  // Base palette text & accents
  assertAaContrast('Dark --ink on --bg-app', 'var(--ink)', 'var(--bg-app)', 'var(--bg-app)', vars);
  assertAaContrast('Dark --ink-muted on --bg-surface', 'var(--ink-muted)', 'var(--bg-surface)', 'var(--bg-surface)', vars);
  assertAaContrast('Dark --ink-muted on --bg-elevated', 'var(--ink-muted)', 'var(--bg-elevated)', 'var(--bg-elevated)', vars);
  assertAaContrast('Dark --accent-ink on --bg-elevated', 'var(--accent-ink)', 'var(--bg-elevated)', 'var(--bg-elevated)', vars);

  // Display & shared buttons
  const btnPrimary = extractRuleDeclarations(stylesCss, '.btn-primary');
  assertAaContrast('Dark .btn-primary', btnPrimary.color, btnPrimary.background, 'var(--bg-surface)', vars);

  const btnNav = extractRuleDeclarations(stylesCss, '.btn-nav');
  assertAaContrast('Dark .btn-nav on topbar', btnNav.color, btnNav.background, 'var(--bg-surface)', vars);
  assertAaContrast('Dark .btn-nav on inspector card', btnNav.color, btnNav.background, 'var(--bg-elevated)', vars);

  const diffPill = extractRuleDeclarations(tutorialCss, '.difficulty-pill');
  assertAaContrast('Dark .difficulty-pill', diffPill.color, diffPill.background, 'var(--bg-elevated)', vars);

  const formulaPill = extractRuleDeclarations(tutorialCss, '.formula-pill');
  assertAaContrast('Dark .formula-pill', formulaPill.color, formulaPill.background, 'var(--bg-elevated)', vars);

  // Tutorial badges, phase cue, and CTAs
  const phaseCue = extractRuleDeclarations(tutorialCss, '.phase-cue-pill');
  const phaseBadge = extractRuleDeclarations(tutorialCss, '.phase-badge');
  assertAaContrast('Dark .phase-badge', phaseBadge.color, phaseBadge.background, phaseCue.background, vars);

  const phaseBadgeCinch = extractRuleDeclarations(tutorialCss, '.phase-badge--cinch');
  assertAaContrast('Dark .phase-badge--cinch', phaseBadge.color, phaseBadgeCinch.background, phaseCue.background, vars);
  assertAaContrast('Dark .phase-cue-pill text', phaseCue.color, phaseCue.background, 'var(--bg-stage)', vars);

  const tutorialCta = extractRuleDeclarations(tutorialCss, '.tutorial-cta');
  assertAaContrast('Dark .tutorial-cta', tutorialCta.color, tutorialCta.background, dockBg, vars);

  const tutorialCtaHover = extractRuleDeclarations(tutorialCss, '.tutorial-cta:hover');
  assertAaContrast('Dark .tutorial-cta:hover', tutorialCta.color, tutorialCtaHover.background, dockBg, vars);

  const pressedBtn = extractRuleDeclarations(tutorialCss, '.tutorial-btn[aria-pressed="true"]');
  assertAaContrast('Dark .tutorial-btn[aria-pressed="true"]', pressedBtn.color, pressedBtn.background, dockBg, vars);

  // Scrubber labels, playback ticks, and callouts
  const scrubLabels = extractRuleDeclarations(tutorialCss, '.phase-scrub-labels');
  assertAaContrast('Dark .phase-scrub-labels', scrubLabels.color, dockBg, dockBg, vars);

  const scrubActive = extractRuleDeclarations(tutorialCss, '.phase-scrub-labels span.is-active');
  assertAaContrast('Dark .phase-scrub-labels span.is-active', scrubActive.color, dockBg, dockBg, vars);

  const alphaVal = extractRuleDeclarations(stylesCss, '.cloth-alpha-val');
  assertAaContrast('Dark .cloth-alpha-val', alphaVal.color, dockBg, dockBg, vars);

  const tickBtn = extractRuleDeclarations(stylesCss, '.step-ticks button');
  assertAaContrast('Dark .step-ticks button', tickBtn.color, tickBtn.background, dockBg, vars);

  const tickDone = extractRuleDeclarations(stylesCss, '.step-ticks button.done');
  assertAaContrast('Dark .step-ticks button.done', tickBtn.color, tickDone.background, dockBg, vars);

  const tickCur = extractRuleDeclarations(stylesCss, '.step-ticks button.cur');
  assertAaContrast('Dark .step-ticks button.cur', tickCur.color, tickCur.background, dockBg, vars);

  const mistakeCallout = extractRuleDeclarations(tutorialCss, '.mistake-callout');
  const mistakeStrong = getEffectiveDeclarations(combinedCss, '.mistake-callout strong', ThemeVariant.DARK);
  assertAaContrast('Dark .mistake-callout strong', mistakeStrong.color, mistakeCallout.background, 'var(--bg-elevated)', vars);

  const roadmapDone = getEffectiveDeclarations(combinedCss, '.roadmap-done-badge', ThemeVariant.DARK);
  assertAaContrast('Dark .roadmap-done-badge', roadmapDone.color, 'var(--bg-elevated)', 'var(--bg-elevated)', vars);
});

test('all live Light UI theme CSS color pairs (including dark playback dock) pass WCAG 2.1 AA (>= 4.5:1)', async () => {
  const stylesCss = await readRepoFile('styles.css');
  const tutorialCss = await readRepoFile('apps/tutorial/tutorial.css');
  const combinedCss = `${stylesCss}\n${tutorialCss}`;
  const vars = parseThemeVariables(stylesCss, ThemeVariant.LIGHT);

  const dockBg = extractRuleDeclarations(stylesCss, '.transport').background;

  assertAaContrast('Light --ink on --bg-app', 'var(--ink)', 'var(--bg-app)', 'var(--bg-app)', vars);
  assertAaContrast('Light --ink-muted on --bg-surface', 'var(--ink-muted)', 'var(--bg-surface)', 'var(--bg-surface)', vars);
  assertAaContrast('Light --ink-muted on --bg-elevated', 'var(--ink-muted)', 'var(--bg-elevated)', 'var(--bg-elevated)', vars);
  assertAaContrast('Light --accent-ink on --bg-elevated', 'var(--accent-ink)', 'var(--bg-elevated)', 'var(--bg-elevated)', vars);

  const btnPrimary = extractRuleDeclarations(stylesCss, '.btn-primary');
  assertAaContrast('Light .btn-primary', btnPrimary.color, btnPrimary.background, 'var(--bg-surface)', vars);

  const btnNav = extractRuleDeclarations(stylesCss, '.btn-nav');
  assertAaContrast('Light .btn-nav on topbar', btnNav.color, btnNav.background, 'var(--bg-surface)', vars);
  assertAaContrast('Light .btn-nav on inspector card', btnNav.color, btnNav.background, 'var(--bg-elevated)', vars);

  const diffPill = extractRuleDeclarations(tutorialCss, '.difficulty-pill');
  assertAaContrast('Light .difficulty-pill', diffPill.color, diffPill.background, 'var(--bg-elevated)', vars);

  const formulaPill = extractRuleDeclarations(tutorialCss, '.formula-pill');
  assertAaContrast('Light .formula-pill', formulaPill.color, formulaPill.background, 'var(--bg-elevated)', vars);

  // Scrubber & dock stay dark in Light UI — verify they do not inherit low-contrast light variables
  const scrubLabels = getEffectiveDeclarations(combinedCss, '.phase-scrub-labels', ThemeVariant.LIGHT);
  assertAaContrast('Light .phase-scrub-labels on dark dock', scrubLabels.color, dockBg, dockBg, vars);

  const scrubActive = getEffectiveDeclarations(combinedCss, '.phase-scrub-labels span.is-active', ThemeVariant.LIGHT);
  assertAaContrast('Light .phase-scrub-labels span.is-active on dark dock', scrubActive.color, dockBg, dockBg, vars);

  const pressedBtn = getEffectiveDeclarations(combinedCss, '.tutorial-btn[aria-pressed="true"]', ThemeVariant.LIGHT);
  assertAaContrast('Light .tutorial-btn[aria-pressed="true"] on dark dock', pressedBtn.color, pressedBtn.background, dockBg, vars);

  const mistakeCallout = extractRuleDeclarations(tutorialCss, '.mistake-callout');
  const mistakeStrong = getEffectiveDeclarations(combinedCss, '.mistake-callout strong', ThemeVariant.LIGHT);
  assertAaContrast('Light .mistake-callout strong', mistakeStrong.color, mistakeCallout.background, 'var(--bg-elevated)', vars);

  const roadmapDone = getEffectiveDeclarations(combinedCss, '.roadmap-done-badge', ThemeVariant.LIGHT);
  assertAaContrast('Light .roadmap-done-badge', roadmapDone.color, 'var(--bg-elevated)', 'var(--bg-elevated)', vars);
});
