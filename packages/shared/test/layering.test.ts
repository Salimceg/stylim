import { describe, expect, it } from 'vitest';
import { DEMO_ITEMS, planLayers, type GarmentLayer, type WardrobeItem } from '../src';

const piece = (category: WardrobeItem['category'], layer?: GarmentLayer): WardrobeItem => ({
  ...DEMO_ITEMS.find((item) => item.category === category)!,
  id: `own-${category}`,
  layer,
});
const top: GarmentLayer = {
  kind: 'upper-body',
  avatarId: 'me',
  hem: 800,
  sideHem: 780,
  left: 370,
  right: 650,
  hipLeft: 360,
  hipRight: 664,
  handEnd: 920,
};
const numbers = (path: string) => [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number);

describe('joining prepared pictures on a personal avatar', () => {
  it('keeps older pieces without layer data complete', () => {
    const plan = planLayers([piece('TOP'), piece('BOTTOM'), piece('SHOES')], 'me');
    expect(plan.base).toBeNull();
    expect(plan.clips.size).toBe(0);
    expect(plan.hidden.size).toBe(0);
  });
  it('shows only the lower avatar and hides the waist beside a top', () => {
    const plan = planLayers(
      [piece('TOP', top), piece('BOTTOM', { kind: 'bottom', cuff: 1350, long: true, avatarId: 'me' })],
      'me',
    );
    expect(plan.base).toMatch(/^M372 754H648/);
    expect(plan.base).toContain('M0 919H1024V1536H0Z');
    expect(plan.clips.get('own-BOTTOM')).toMatch(/^M372 754H648/);
    expect(plan.clips.has('own-TOP')).toBe(false);
  });
  it('hides shoe collars only under long trousers', () => {
    const shoes = piece('SHOES', { kind: 'shoes', avatarId: 'me' });
    const long = planLayers([shoes, piece('BOTTOM', { kind: 'bottom', cuff: 1350, long: true })], 'me');
    expect(long.clips.get('own-SHOES')).toBe('M0 1260H1024V1536H0Z');
    const short = planLayers([shoes, piece('BOTTOM', { kind: 'bottom', cuff: 1040, long: false })], 'me');
    expect(short.clips.has('own-SHOES')).toBe(false);
  });
  it('never draws a picture that contains another avatar', () => {
    const plan = planLayers([piece('TOP', { ...top, avatarId: 'someone-else' })], 'me');
    expect([...plan.hidden]).toEqual(['own-TOP']);
    expect(plan.base).toBeNull();
  });
  it('keeps every coordinate on the canvas for damaged records', () => {
    const broken = {
      ...top,
      hem: Number.NaN,
      sideHem: -5e9,
      left: -1e9,
      right: 1e9,
      hipLeft: Infinity,
      handEnd: -1,
    } as GarmentLayer;
    const plan = planLayers([piece('TOP', broken), piece('BOTTOM')], 'me');
    for (const value of [...numbers(plan.base!), ...numbers(plan.clips.get('own-BOTTOM')!)]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1536);
    }
  });
});
