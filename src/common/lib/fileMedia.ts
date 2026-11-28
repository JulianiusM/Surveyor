/**
 * Owns the reviewed raster-image and PDF media vocabulary for uploads across Surveyor.
 * Browser file choosers and server parser configuration derive MIME types and filename extensions
 * from these same descriptors. Chooser text only describes accepted files: the uploading server
 * still performs its independent MIME, extension, size and feature-admission checks.
 */

const imageMedia = [
    {mime: 'image/jpeg', extensions: ['.jpg', '.jpeg']},
    {mime: 'image/png', extensions: ['.png']},
    {mime: 'image/gif', extensions: ['.gif']},
];
const pdfMedia = {mime: 'application/pdf', extensions: ['.pdf']};

export const imageMimeTypes: readonly string[] = Object.freeze(imageMedia.map(media => media.mime));
export const proofMimeTypes: readonly string[] = Object.freeze([...imageMimeTypes, pdfMedia.mime]);
export const imageFileAccept = imageMimeTypes.join(',');
export const proofFileAccept = proofMimeTypes.join(',');

/**
 * Derive parser MIME and filename-extension lists from independent image/PDF admission switches.
 * allowImages includes all reviewed raster descriptors; allowPdf adds PDF after them. Either or
 * both may be false, producing empty lists when neither is enabled. The returned arrays are fresh
 * configuration values and do not themselves inspect or authorize an uploaded file.
 */
export function uploadFileMedia(allowImages: boolean, allowPdf: boolean) {

    // Preserve image-before-PDF selection for both independent parser checks.
    const admitted = [...allowImages ? imageMedia : [], ...allowPdf ? [pdfMedia] : []];
    return {mimeTypes: admitted.map(media => media.mime), extensions: admitted.flatMap(media => media.extensions)};
}

/**
 * Test whether the supplied MIME string exactly belongs to the reviewed raster-image set.
 * Case, whitespace and parameters are not normalized, so unsupported or differently serialized
 * values return false. Server upload owners decide how this membership fact affects admission.
 */
export function isImageMimeType(value: string): boolean { return imageMimeTypes.includes(value); }

/**
 * Test exact membership in the proof-upload MIME set, which combines reviewed images with PDF.
 * The supplied string is not inferred from a filename or normalized. A true result supplies one
 * upload check; it does not replace extension, file-size or invoice-ownership validation.
 */
export function isProofMimeType(value: string): boolean { return proofMimeTypes.includes(value); }
