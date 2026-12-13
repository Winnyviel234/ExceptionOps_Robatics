(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ExceptionOpsDetection = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Higher confidence cutoff reduces weak COCO-SSD detections before tracking.
  const CONFIG = Object.freeze({ maxBoxes: 12, minScore: 0.5, minIoU: 0.25, centerGate: 0.035, scoreAlpha: 0.35 });
  const categoryOf = label => label === 'person' ? 'Persona' : 'Objeto';

  function mapPredictions(predictions, crop, scale) {
    if (!Array.isArray(predictions) || !crop || !(scale > 0)) return [];
    const mapped = predictions.flatMap(prediction => {
      const [bx, by, bw, bh] = prediction?.bbox || [];
      const score = Number(prediction?.score);
      const label = typeof prediction?.class === 'string' ? prediction.class.trim() : '';
      if (!label || !Number.isFinite(score) || score < 0 || score > 1 || ![bx, by, bw, bh].every(Number.isFinite) || bw <= 0 || bh <= 0) return [];
      const left = Math.max(crop.x, crop.x + bx / scale), top = Math.max(crop.y, crop.y + by / scale);
      const right = Math.min(crop.x + crop.w, crop.x + (bx + bw) / scale), bottom = Math.min(crop.y + crop.h, crop.y + (by + bh) / scale);
      const x = left, y = top, w = right - left, h = bottom - top;
      if (w <= 0 || h <= 0) return [];
      return [{ classLabel: label, category: categoryOf(label), score, x, y, w, h }];
    }).sort((a, b) => b.score - a.score);
    const unique = [];
    for (const item of mapped) {
      if (unique.some(saved => saved.classLabel === item.classLabel && intersectionOverUnion(saved, item) >= 0.75)) continue;
      unique.push(item);
    }
    return unique;
  }

  function intersectionOverUnion(a, b) {
    const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const intersection = width * height;
    return intersection / (a.w * a.h + b.w * b.h - intersection || 1);
  }

  function updateTracks(previous, detections, nextId, now, options = CONFIG) {
    const diagonal = Math.hypot(options.frameWidth || 1, options.frameHeight || 1);
    const tracks = previous.map(track => ({ ...track, classVotes: { ...track.classVotes } }));
    const unmatched = new Set(tracks.map((_, index) => index));
    let serial = nextId;

    for (const detection of [...detections].sort((a, b) => b.score - a.score)) {
      let bestIndex = -1, bestQuality = -Infinity;
      const cx = detection.x + detection.w / 2, cy = detection.y + detection.h / 2;
      for (const index of unmatched) {
        const track = tracks[index];
        if (track.category !== detection.category) continue;
        const overlap = intersectionOverUnion(track, detection);
        const sameClass = track.classLabel === detection.classLabel;
        // Object is a broad visual category. Do not let a nearby, differently
        // classified object inherit this track unless the boxes almost coincide.
        if (!sameClass && overlap < (options.classSwitchIoU ?? 0.55)) continue;
        const distance = Math.hypot(cx - (track.x + track.w / 2), cy - (track.y + track.h / 2)) / diagonal;
        const minIoU = options.minIoU ?? CONFIG.minIoU;
        const centerGate = options.centerGate ?? CONFIG.centerGate;
        if (overlap < minIoU && distance > centerGate) continue;
        const quality = overlap + (distance <= centerGate ? 0.1 : 0) + (sameClass ? 0.12 : 0);
        if (quality > bestQuality) {
          bestQuality = quality;
          bestIndex = index;
        }
      }

      if (bestIndex < 0) {
        tracks.push({ ...detection, id: ++serial, detectionId: `scan-${now.toString(36)}-${serial}`, classVotes: { [detection.classLabel]: detection.score }, hits: 1, misses: 0, score: detection.score, detectedAt: now });
        continue;
      }

      unmatched.delete(bestIndex);
      const track = tracks[bestIndex];
      for (const key of ['x', 'y', 'w', 'h']) track[key] += (detection[key] - track[key]) * 0.5;
      for (const label of Object.keys(track.classVotes)) track.classVotes[label] *= 0.8;
      track.classVotes[detection.classLabel] = (track.classVotes[detection.classLabel] || 0) + detection.score;
      track.classLabel = Object.keys(track.classVotes).reduce((left, right) => track.classVotes[left] >= track.classVotes[right] ? left : right);
      track.category = categoryOf(track.classLabel);
      track.score += ((detection.score - track.score) * (options.scoreAlpha ?? CONFIG.scoreAlpha));
      track.hits++;
      track.misses = 0;
      track.detectedAt = now;
    }

    for (const index of unmatched) tracks[index].misses++;
    const retained = tracks.filter(track => track.misses < (track.hits >= 3 ? 4 : 2));
    return { tracks: retained, nextId: serial };
  }

  function normalizeBox(box, frameWidth, frameHeight) {
    if (!(frameWidth > 0 && frameHeight > 0)) throw new Error('Dimensiones de fotograma inválidas.');
    const left = Math.min(1, Math.max(0, box.x / frameWidth));
    const top = Math.min(1, Math.max(0, box.y / frameHeight));
    const right = Math.min(1, Math.max(left, (box.x + box.w) / frameWidth));
    const bottom = Math.min(1, Math.max(top, (box.y + box.h) / frameHeight));
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  function hasRecentDuplicate(history, candidate, now, ttlMs = 120000) {
    return history.some(saved => {
      if (now - saved.reportedAt > ttlMs || now < saved.reportedAt) return false;
      if (saved.detectionId === candidate.detectionId) return true;
      if (saved.category !== candidate.category) return false;
      const a = saved.bbox, b = candidate.bbox;
      const overlap = intersectionOverUnion({ x: a.x, y: a.y, w: a.width, h: a.height }, { x: b.x, y: b.y, w: b.width, h: b.height });
      return overlap >= 0.65;
    });
  }

  return { CONFIG, categoryOf, mapPredictions, intersectionOverUnion, updateTracks, normalizeBox, hasRecentDuplicate };
});
