/* Copyright 2026 Julian Malovanij. Licensed under the Apache License, Version 2.0. */

/**
 * Distinguishes missing managed figures while validating an existing translated Help article.
 * The trusted-source validator reports this category only after checking its other authored tokens;
 * the complete-source resolver may then consider a separately validated whole English replacement.
 * Missing localized articles retain the basic source selector's separate English fallback. Unsafe
 * content, invalid anchors and unrelated read failures cannot justify that English replacement.
 * This error retains diagnostics without performing file access, selecting content or changing a source root.
 */

/**
 * Marks a managed figure missing from the translated article's reviewed corpus.
 * Within existing-translation validation, this identity permits checking a complete English article;
 * its availability, figures and anchors are still checked separately before replacement is selected.
 * Absent-article fallback belongs to the basic source selector. The inherited Error constructor retains
 * the validation diagnostic without exposing another filesystem root or making that selection itself.
 */
export class MissingLocalizedHelpAssetsError extends Error {}
