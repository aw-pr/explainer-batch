import { sniffImageType, type AssetExt } from './asset';
import { buildCaptionIndex, selectCaption } from './captions';
import { imageBoxes, pageSizePts, renderGrey, type GreyMap, type Rect } from './geometry';
import { labelsEqual, matchCaption, type LabelKey } from './label';
import { cropPdfRegion, embeddedImagePpi, renderDpiFor } from './pdf-crop';
import { locateRegion, pageBlocks, regionOnPage, type PageBlock } from './region';
import type { FigureRequest } from './request';

export interface LocatedFigure {
  ok: true;
  label: LabelKey;
  captionText?: string;
  page?: number;
  regionPt?: Rect;
  bytes: Buffer;
  ext: AssetExt;
  width?: number;
  height?: number;
  provenance: 'arxiv-source' | 'pdf-embedded' | 'pdf-vector-crop' | 'dom-asset' | 'vlm-crop';
  calls: { picker: 0 | 1; verify: 0 | 1 };
  notes: string[];
}

export interface NoFigure {
  ok: false;
  reason: 'no-request' | 'source-unavailable' | 'label-not-found' | 'pin-not-found' | 'region-too-small';
  labels?: string[];
  notes: string[];
}

export async function locateFigure(request: FigureRequest): Promise<LocatedFigure | NoFigure> {
  if (!request.label) return { ok: false, reason: 'no-request', notes: [] };
  const pdfPath = request.source.pdfPath;
  if (!pdfPath) return { ok: false, reason: 'source-unavailable', notes: [] };
  let notes: string[] = [];
  try {
    const index = buildCaptionIndex(pdfPath);
    const region = locateRegion(pdfPath, request.label, {
      pageHint: request.pageHint, forceRegionCrop: request.forceRegionCrop, index,
    });
    if (!region.ok) {
      return { ...region, reason: region.reason === 'label-not-found' && request.pinned ? 'pin-not-found' : region.reason };
    }
    notes = [...region.notes];
    if (region.ambiguous) notes.push('ambiguous-region: union region taken');
    const caption = selectCaption(index, request.label, request.pageHint);
    if (!caption.ok) return { ok: false, reason: 'source-unavailable', notes };
    const ppi = region.provenance === 'pdf-embedded' ? embeddedImagePpi(pdfPath, region.page) : null;
    const crop = cropPdfRegion(pdfPath, region.page, region.cropBox, renderDpiFor(region.provenance, ppi));
    const ext = crop && sniffImageType(crop.bytes);
    if (!crop || !ext) return { ok: false, reason: 'source-unavailable', notes };
    return {
      ok: true,
      label: { ...caption.entry.key, ...(request.label.panel && { panel: request.label.panel }) },
      captionText: caption.entry.text,
      page: region.page,
      regionPt: region.cropBox,
      bytes: crop.bytes,
      ext,
      width: crop.width,
      height: crop.height,
      provenance: region.provenance,
      calls: { picker: 0, verify: 0 },
      notes,
    };
  } catch (error) {
    return { ok: false, reason: 'source-unavailable', notes: [...notes, error instanceof Error ? error.message : String(error)] };
  }
}

export interface LocalMiss { ok: false; reason: string }

const area = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const sentences = (b: PageBlock) => b.lineCount >= 2 && b.wordCount >= 12 && b.wordCount / b.lineCount >= 5;

/** Ink inside the measured content that no text block explains, as a box in points. */
function graphicExtent(grey: GreyMap, size: { w: number; h: number }, content: Rect, blocks: PageBlock[]): Rect | null {
  const sx = size.w / grey.width, sy = size.h / grey.height;
  const text = blocks.map(b => ({ x0: b.box.x0 - 2, y0: b.box.y0 - 2, x1: b.box.x1 + 2, y1: b.box.y1 + 2 }));
  let extent: Rect | null = null;
  for (let y = Math.max(0, Math.floor(content.y0 / sy)); y < Math.min(grey.height, Math.ceil(content.y1 / sy)); y++) {
    for (let x = Math.max(0, Math.floor(content.x0 / sx)); x < Math.min(grey.width, Math.ceil(content.x1 / sx)); x++) {
      if (grey.data[y * grey.width + x] >= 200) continue;
      const px = (x + 0.5) * sx, py = (y + 0.5) * sy;
      if (text.some(t => px >= t.x0 && px <= t.x1 && py >= t.y0 && py <= t.y1)) continue;
      extent = extent
        ? { x0: Math.min(extent.x0, x * sx), y0: Math.min(extent.y0, y * sy),
          x1: Math.max(extent.x1, (x + 1) * sx), y1: Math.max(extent.y1, (y + 1) * sy) }
        : { x0: x * sx, y0: y * sy, x1: (x + 1) * sx, y1: (y + 1) * sy };
    }
  }
  return extent;
}

/**
 * Renders a whole labelled figure from its measured page region when no single
 * embedded image carries it. Every uncertain layout is a miss with a reason:
 * panel labels, a missing, repeated or continued caption, disjoint content
 * bands, a region the embedded path already declined, caption or prose inside
 * the content, text-only content and failed PDF tools.
 */
export function locateVectorFigure(request: FigureRequest): LocatedFigure | LocalMiss {
  const miss = (reason: string): LocalMiss => ({ ok: false, reason });
  const want = request.label;
  if (!want) return miss('no figure label');
  if (want.panel) return miss('panel labels are not cropped locally');
  const pdfPath = request.source.pdfPath;
  if (!pdfPath) return miss('no local PDF');
  try {
    const matches = buildCaptionIndex(pdfPath).filter(c => labelsEqual(c.key, want));
    if (matches.length === 0) return miss('caption not found');
    if (matches.length > 1) return miss(`${matches.length} captions carry this label`);
    const caption = matches[0];
    if (caption.continued || caption.key.panel) return miss('caption is a continuation or a panel');
    const size = pageSizePts(pdfPath, caption.page);
    if (!size) throw new Error('pdfinfo returned no page size');
    const blocks = pageBlocks(pdfPath, caption.page);
    const grey = renderGrey(pdfPath, caption.page);
    const region = regionOnPage(size, blocks, grey, imageBoxes(pdfPath, caption.page), caption,
      { forceRegionCrop: request.forceRegionCrop });
    if (!region.ok) return miss(region.reason);
    if (region.ambiguous) return miss('disjoint content bands');
    if (region.provenance !== 'pdf-vector-crop') return miss('the region is one embedded image the embedded path declined');
    if (region.page !== caption.page) return miss('region left the caption page');
    if (area(region.contentBox, region.captionBox) > 0) return miss('content overlaps its caption');
    if (blocks.some(b => area(region.contentBox, b.box) > 0 && (matchCaption(b.text) || sentences(b)))) {
      return miss('content overlaps prose or another caption');
    }
    const graphic = graphicExtent(grey, size, region.contentBox, blocks);
    if (!graphic || graphic.x1 - graphic.x0 < 10 || graphic.y1 - graphic.y0 < 10) return miss('no graphic content');
    const crop = cropPdfRegion(pdfPath, caption.page, region.cropBox, renderDpiFor('pdf-vector-crop'));
    const ext = crop && sniffImageType(crop.bytes);
    if (!crop || !ext) return miss('region render failed');
    return {
      ok: true, label: caption.key, captionText: caption.text, page: caption.page, regionPt: region.cropBox,
      bytes: crop.bytes, ext, width: crop.width, height: crop.height,
      provenance: 'pdf-vector-crop', calls: { picker: 0, verify: 0 },
      notes: request.pageHint !== undefined && request.pageHint !== caption.page ? ['page-hint-ignored'] : [],
    };
  } catch (error) {
    return miss(`PDF tools failed (${error instanceof Error ? error.message : String(error)})`);
  }
}
