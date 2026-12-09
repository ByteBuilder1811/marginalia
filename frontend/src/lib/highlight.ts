export interface Interval { id: number; start: number; end: number }
export interface Segment { text: string; start: number; ids: number[] }

/** Split text at every citation boundary so overlapping citations stay addressable. */
export function segment(text: string, intervals: Interval[]): Segment[] {
  const cuts = new Set([0, text.length]);
  for (const i of intervals) {
    cuts.add(Math.max(0, Math.min(i.start, text.length)));
    cuts.add(Math.max(0, Math.min(i.end, text.length)));
  }
  const points = [...cuts].sort((a, b) => a - b);
  return points.slice(0, -1).map((start, n) => {
    const end = points[n + 1];
    return {
      text: text.slice(start, end), start,
      ids: intervals.filter((i) => i.start <= start && i.end >= end).map((i) => i.id),
    };
  });
}
