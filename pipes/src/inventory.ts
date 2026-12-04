import { active, type Design, type Material, type Project, type Prop } from './model';

export function quantities(design: Design) {
  const used = new Map<string, number>();
  for (const part of design.parts) used.set(part.material, (used.get(part.material) ?? 0) + 1);
  return used;
}
export const capacity = (stock: Material) => Math.max(0, stock.total - stock.unavailable - stock.held - stock.consumed);

function verifiedWindow(prop: Prop) {
  return prop.start != null && prop.finish != null && prop.start < prop.finish;
}
export function sharesTime(a: Prop, b: Prop, project: Project) {
  return !project.rules.reuse || !verifiedWindow(a) || !verifiedWindow(b) || (a.start! < b.finish! && b.start! < a.finish!);
}
export function reservations(project: Project, overrides = new Map<string, Design>(), skip = new Set<string>()) {
  const always = new Map<string, number>();
  const events: { time: number; direction: number; used: Map<string, number> }[] = [];
  for (const prop of project.props) {
    if (skip.has(prop.id) || (!overrides.has(prop.id) && !prop.reserve)) continue;
    const used = quantities(overrides.get(prop.id) ?? active(prop));
    if (project.rules.reuse && verifiedWindow(prop)) {
      events.push({ time: prop.start!, direction: 1, used }, { time: prop.finish!, direction: -1, used });
    } else {
      for (const [id, count] of used) always.set(id, (always.get(id) ?? 0) + count);
    }
  }
  const peak = new Map(always);
  const current = new Map(always);
  events.sort((a, b) => a.time - b.time || a.direction - b.direction);
  for (const event of events) for (const [id, count] of event.used) {
    const next = (current.get(id) ?? 0) + event.direction * count;
    current.set(id, next);
    peak.set(id, Math.max(next, peak.get(id) ?? 0));
  }
  return peak;
}
export function shortages(project: Project, overrides = new Map<string, Design>(), skip = new Set<string>()) {
  const catalog = new Map(project.materials.map(material => [material.id, material]));
  return [...reservations(project, overrides, skip)].flatMap(([id, count]) => {
    const item = catalog.get(id);
    const needed = count - (item ? capacity(item) : 0);
    return needed > 0 ? [{ id, item, needed }] : [];
  });
}
export function ledger(project: Project) {
  const used = reservations(project);
  const planned = new Map<string, number>();
  for (const record of project.cuts) if (record.status === 'planned') planned.set(record.source, (planned.get(record.source) ?? 0) + 1);
  return project.materials.map(item => {
    const assigned = used.get(item.id) ?? 0;
    const plannedCuts = planned.get(item.id) ?? 0;
    return { ...item, assigned, plannedCuts, remaining: Math.max(0, capacity(item) - assigned),
      additional: Math.max(0, assigned - capacity(item)) };
  });
}

export type CutBin = { stock: string; length: number; cuts: number[]; remainder: number; waste: number };
export function cutStock(request: number[], materials: Material[], opts: { kerf: number; offcut: number; limit?: number }) {
  const lengths = [...request].sort((a, b) => b - a);
  const stock = materials.filter(item => item.kind === 'pipe' && item.length != null && !item.fixed)
    .sort((a, b) => a.length! - b.length! || a.id.localeCompare(b.id));
  const available = stock.map(capacity);
  const bins: CutBin[] = [];
  const limit = opts.limit ?? 50000;
  let explored = 0;
  let best: CutBin[] | null = null;
  let bestScore = Infinity;
  function visit(index: number) {
    if (++explored > limit) return;
    if (index === lengths.length) {
      const score = bins.length * 1e9 + bins.reduce((sum, bin) => sum + (bin.length - bin.remainder) + bin.waste, 0);
      if (score < bestScore) { bestScore = score; best = structuredClone(bins); }
      return;
    }
    if (bins.length * 1e9 > bestScore) return;
    const target = lengths[index];
    const states = new Set<number>();
    for (const bin of bins) {
      if (states.has(bin.remainder)) continue;
      states.add(bin.remainder);
      const cost = Math.abs(bin.remainder - target) < 1e-6 ? target : target + opts.kerf;
      if (cost > bin.remainder + 1e-6) continue;
      const prior = { remainder: bin.remainder, waste: bin.waste };
      bin.cuts.push(target);
      bin.remainder = Math.max(0, bin.remainder - cost);
      bin.waste = bin.length - bin.cuts.reduce((a, b) => a+b, 0) - (bin.remainder >= opts.offcut ? bin.remainder : 0);
      visit(index+1);
      bin.cuts.pop();
      Object.assign(bin, prior);
    }
    for (const [i, item] of stock.entries()) {
      if (available[i] === 0) continue;
      const stockLength = item.length!;
      const cost = Math.abs(stockLength - target) < 1e-6 ? target : target + opts.kerf;
      if (cost > stockLength + 1e-6) continue;
      const remainder = Math.max(0, stockLength - cost);
      bins.push({ stock: item.id, length: stockLength, cuts: [target], remainder,
        waste: stockLength - target - (remainder >= opts.offcut ? remainder : 0) });
      available[i]--;
      visit(index+1);
      available[i]++;
      bins.pop();
    }
  }
  if (lengths.every(value => value > 0) && opts.kerf >= 0 && opts.offcut >= 0) visit(0);
  return { bins: best as CutBin[] | null, explored: Math.min(explored, limit), complete: explored <= limit };
}
