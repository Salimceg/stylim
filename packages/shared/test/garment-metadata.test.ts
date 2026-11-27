import { describe, expect, it } from 'vitest';
import {
  CATEGORIES,
  COLOR_OPTIONS,
  DEMO_ITEMS,
  FIT_OPTIONS,
  LENGTH_OPTIONS,
  PATTERN_OPTIONS,
  SUBCATEGORY_OPTIONS,
  colorLabel,
  colorSwatch,
  itemMatchesSearch,
  metadataLabel,
  normalizeItemColors,
  type WardrobeItem,
} from '../src';

describe('garment metadata labels', () => {
  it('covers all existing demo metadata without relabeling it as unknown', () => {
    for (const item of DEMO_ITEMS) {
      expect(SUBCATEGORY_OPTIONS[item.category].some(({ value }) => value === item.subcategory)).toBe(true);
      expect(FIT_OPTIONS.some(({ value }) => value === item.fit)).toBe(true);
      expect(PATTERN_OPTIONS.some(({ value }) => value === item.pattern)).toBe(true);
      expect(LENGTH_OPTIONS.some(({ value }) => value === item.length)).toBe(true);
      expect(normalizeItemColors(item.colors)).toEqual(item.colors);
      for (const color of item.colors) expect(colorSwatch(color)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('offers an explicit unknown choice and keeps legacy custom text readable', () => {
    const catalogs = [
      ...CATEGORIES.map((category) => SUBCATEGORY_OPTIONS[category]),
      FIT_OPTIONS,
      PATTERN_OPTIONS,
      LENGTH_OPTIONS,
    ];
    for (const options of catalogs) {
      expect(options.find(({ value }) => value === 'unknown')?.label).toBe('Belirtilmedi');
      expect(new Set(options.map(({ value }) => value)).size).toBe(options.length);
      expect(metadataLabel(options, ' unknown ')).toBe('Belirtilmedi');
      expect(metadataLabel(options, '   ')).toBe('Belirtilmedi');
      expect(metadataLabel(options, ' Özel eski bilgi ')).toBe('Özel eski bilgi');
    }
    expect(metadataLabel(SUBCATEGORY_OPTIONS.TOP, ' tshirt ')).toBe('Tişört');
    expect(metadataLabel(FIT_OPTIONS, ' WIDE-LEG ')).toBe('Geniş paça');
  });
});

describe('garment colors', () => {
  it('normalizes hex shorthand, names and legacy grey without changing the input', () => {
    const values = [' #AbC ', '#aabbcc', ' BLUE ', 'blue', 'grey', 'GRAY', '#Ff0000'];
    expect(normalizeItemColors(values)).toEqual(['#aabbcc', 'blue', 'gray', '#ff0000']);
    expect(values).toEqual([' #AbC ', '#aabbcc', ' BLUE ', 'blue', 'grey', 'GRAY', '#Ff0000']);
    expect(colorSwatch('#aBc')).toBe('#aabbcc');
    expect(colorLabel('#ABC')).toBe('#aabbcc');
    expect(colorLabel(' BLUE ')).toBe('Mavi');
    expect(colorLabel('grey')).toBe('Gri');
    expect(colorSwatch('grey')).toBe(colorSwatch('gray'));
  });

  it('keeps the supported legacy palette and provides safe swatches for every option', () => {
    const legacy = [
      'white',
      'black',
      'cream',
      'beige',
      'navy',
      'gray',
      'olive',
      'brown',
      'blue',
      'burgundy',
      'sage',
      'terracotta',
    ];
    for (const value of legacy) expect(normalizeItemColors([value])).toEqual([value]);
    for (const option of COLOR_OPTIONS) {
      expect(colorLabel(option.value)).toBe(option.label);
      expect(colorSwatch(option.value)).toBe(option.swatch);
      expect(option.swatch).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('keeps unspecified colors empty and limits unique colors to five', () => {
    expect(normalizeItemColors([])).toEqual([]);
    expect(normalizeItemColors(['red', 'blue', 'green', 'white', 'black', ' RED '])).toEqual([
      'red',
      'blue',
      'green',
      'white',
      'black',
    ]);
    expect(() => normalizeItemColors(['red', 'blue', 'green', 'white', 'black', 'pink'])).toThrow(
      'En fazla 5 renk seçebilirsin.',
    );
  });

  it('rejects empty, malformed, active-content and unsupported color values', () => {
    const invalid = [
      '',
      ' ',
      'unknown',
      '#12',
      '#abcd',
      '#12345678',
      '#abcdefg',
      'rgb(1,2,3)',
      'var(--color)',
      'transparent',
      'url(https://example.test/color.svg)',
      'red;display:none',
      'blue\u0000',
      '<svg>',
      'not-a-color',
    ];
    for (const value of invalid) {
      expect(() => normalizeItemColors([value]), value).toThrow('Geçerli bir renk seç');
      expect(colorSwatch(value), value).toBeNull();
      expect(colorLabel(value), value).toBe('Belirtilmedi');
    }
    expect(() => normalizeItemColors([123 as unknown as string])).toThrow('Geçerli bir renk seç');
  });
});

describe('garment search', () => {
  const item: WardrobeItem = {
    ...DEMO_ITEMS[0],
    name: 'İPEK ÇİZGİLİ GÖMLEK',
    subcategory: 'SHIRT',
    fit: 'relaxed',
    pattern: 'striped',
    length: 'long',
    colors: ['blue', 'sage'],
  };

  it('matches Turkish labels across metadata fields and requires every query word', () => {
    expect(itemMatchesSearch(item, 'mavi gömlek rahat')).toBe(true);
    expect(itemMatchesSearch(item, 'uzun üst çizgili adaçayı')).toBe(true);
    expect(itemMatchesSearch(item, 'shirt blue relaxed')).toBe(true);
    expect(itemMatchesSearch(item, 'mavi ayakkabı')).toBe(false);
    expect(itemMatchesSearch(item, 'kısa')).toBe(false);
    expect(itemMatchesSearch(item, '   \n ')).toBe(true);
  });

  it('handles Turkish casing, decomposed Unicode and unaccented keyboard input', () => {
    expect(itemMatchesSearch(item, 'ipek çizgili gömlek')).toBe(true);
    expect(itemMatchesSearch(item, 'i\u0307pek c\u0327izgili go\u0308mlek')).toBe(true);
    expect(itemMatchesSearch(item, 'IPEK cizgili gomlek')).toBe(true);
    expect(itemMatchesSearch({ ...item, name: 'KIŞLIK HIRKA' }, 'kışlık hırka')).toBe(true);
    expect(itemMatchesSearch(item, '  İPEK \n MAVİ  ')).toBe(true);
  });

  it('searches custom legacy metadata without inferring missing information', () => {
    const legacy = {
      ...item,
      name: 'Yeni parçam',
      subcategory: 'Eski özel model',
      fit: 'Ölçüye göre',
      pattern: 'unknown',
      length: 'unknown',
      colors: [],
    };
    expect(itemMatchesSearch(legacy, 'özel ölçüye')).toBe(true);
    expect(itemMatchesSearch(legacy, 'belirtilmedi')).toBe(true);
    expect(itemMatchesSearch(legacy, 'mavi')).toBe(false);
    expect(itemMatchesSearch(legacy, 'düz renk')).toBe(false);
    expect(itemMatchesSearch(legacy, 'tişört')).toBe(false);
    expect(legacy.colors).toEqual([]);
    expect(legacy.pattern).toBe('unknown');
  });
});
