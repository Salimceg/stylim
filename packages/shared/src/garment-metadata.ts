import { CATEGORY_LABELS, type WardrobeCategory, type WardrobeItem } from './models';

export interface MetadataOption {
  readonly value: string;
  readonly label: string;
}

export interface ColorOption extends MetadataOption {
  readonly swatch: string;
}

const UNKNOWN_OPTION: MetadataOption = { value: 'unknown', label: 'Belirtilmedi' };

export const SUBCATEGORY_OPTIONS: Record<WardrobeCategory, readonly MetadataOption[]> = {
  TOP: [
    UNKNOWN_OPTION,
    { value: 'TSHIRT', label: 'Tişört' },
    { value: 'SHIRT', label: 'Gömlek' },
    { value: 'SWEATER', label: 'Kazak / triko' },
    { value: 'HOODIE', label: 'Kapüşonlu sweatshirt' },
    { value: 'SWEATSHIRT', label: 'Sweatshirt' },
    { value: 'BLOUSE', label: 'Bluz' },
    { value: 'TANK', label: 'Atlet' },
    { value: 'CARDIGAN', label: 'Hırka' },
    { value: 'JACKET', label: 'Ceket' },
    { value: 'COAT', label: 'Mont / kaban' },
  ],
  BOTTOM: [
    UNKNOWN_OPTION,
    { value: 'PANTS', label: 'Pantolon' },
    { value: 'JEANS', label: 'Kot pantolon' },
    { value: 'CARGO', label: 'Kargo pantolon' },
    { value: 'SHORTS', label: 'Şort' },
    { value: 'SKIRT', label: 'Etek' },
    { value: 'LEGGINGS', label: 'Tayt' },
    { value: 'JOGGERS', label: 'Eşofman altı' },
  ],
  SHOES: [
    UNKNOWN_OPTION,
    { value: 'SNEAKERS', label: 'Spor ayakkabı' },
    { value: 'LOAFERS', label: 'Loafer' },
    { value: 'BOOTS', label: 'Bot' },
    { value: 'SANDALS', label: 'Sandalet' },
    { value: 'HEELS', label: 'Topuklu ayakkabı' },
    { value: 'FLATS', label: 'Babet' },
    { value: 'DRESS_SHOES', label: 'Klasik ayakkabı' },
    { value: 'SLIPPERS', label: 'Terlik' },
  ],
  GLASSES: [
    UNKNOWN_OPTION,
    { value: 'SUNGLASSES', label: 'Güneş gözlüğü' },
    { value: 'OPTICAL', label: 'Optik gözlük' },
  ],
};

export const FIT_OPTIONS: readonly MetadataOption[] = [
  UNKNOWN_OPTION,
  { value: 'regular', label: 'Standart' },
  { value: 'slim', label: 'Dar' },
  { value: 'relaxed', label: 'Rahat' },
  { value: 'oversized', label: 'Oversize' },
  { value: 'straight', label: 'Düz kesim' },
  { value: 'wide-leg', label: 'Geniş paça' },
  { value: 'skinny', label: 'Vücuda oturan' },
  { value: 'flared', label: 'İspanyol paça' },
];

export const PATTERN_OPTIONS: readonly MetadataOption[] = [
  UNKNOWN_OPTION,
  { value: 'solid', label: 'Düz renk' },
  { value: 'striped', label: 'Çizgili' },
  { value: 'checked', label: 'Kareli' },
  { value: 'floral', label: 'Çiçekli' },
  { value: 'polka-dot', label: 'Puantiyeli' },
  { value: 'printed', label: 'Baskılı' },
  { value: 'animal', label: 'Hayvan desenli' },
  { value: 'geometric', label: 'Geometrik' },
];

export const LENGTH_OPTIONS: readonly MetadataOption[] = [
  UNKNOWN_OPTION,
  { value: 'regular', label: 'Standart boy' },
  { value: 'short', label: 'Kısa' },
  { value: 'long', label: 'Uzun' },
  { value: 'cropped', label: 'Kısa kesim' },
  { value: 'mini', label: 'Mini' },
  { value: 'midi', label: 'Midi' },
  { value: 'maxi', label: 'Maksi' },
  { value: 'ankle', label: 'Bilek boyu' },
];

// Keep the existing demo palette so editing a label never changes its color identity.
export const COLOR_OPTIONS: readonly ColorOption[] = [
  { value: 'white', label: 'Beyaz', swatch: '#eeeae0' },
  { value: 'black', label: 'Siyah', swatch: '#252a27' },
  { value: 'cream', label: 'Krem', swatch: '#e1dccb' },
  { value: 'beige', label: 'Bej', swatch: '#c5b8a1' },
  { value: 'gray', label: 'Gri', swatch: '#a5a59d' },
  { value: 'navy', label: 'Lacivert', swatch: '#303d50' },
  { value: 'blue', label: 'Mavi', swatch: '#718c9d' },
  { value: 'brown', label: 'Kahverengi', swatch: '#674a3c' },
  { value: 'olive', label: 'Zeytin yeşili', swatch: '#7b8064' },
  { value: 'sage', label: 'Adaçayı yeşili', swatch: '#9ba88b' },
  { value: 'burgundy', label: 'Bordo', swatch: '#70423e' },
  { value: 'terracotta', label: 'Kiremit', swatch: '#b16e53' },
  { value: 'green', label: 'Yeşil', swatch: '#527754' },
  { value: 'red', label: 'Kırmızı', swatch: '#bd4545' },
  { value: 'pink', label: 'Pembe', swatch: '#d993ac' },
  { value: 'orange', label: 'Turuncu', swatch: '#d68d4d' },
  { value: 'yellow', label: 'Sarı', swatch: '#dbc367' },
  { value: 'purple', label: 'Mor', swatch: '#8b6aa9' },
];

const colorByValue = new Map(COLOR_OPTIONS.map((option) => [option.value, option]));

export function metadataLabel(options: readonly MetadataOption[], value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'unknown') return UNKNOWN_OPTION.label;
  return options.find((option) => option.value.toLowerCase() === trimmed.toLowerCase())?.label ?? trimmed;
}

function normalizedColor(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (trimmed === 'grey') return 'gray';
  if (colorByValue.has(trimmed)) return trimmed;
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed))
    return `#${[...trimmed.slice(1)].map((character) => character.repeat(2)).join('')}`;
  return null;
}

export function colorLabel(value: string): string {
  const normalized = normalizedColor(value);
  if (!normalized) return UNKNOWN_OPTION.label;
  return colorByValue.get(normalized)?.label ?? normalized;
}

export function colorSwatch(value: string): string | null {
  const normalized = normalizedColor(value);
  if (!normalized) return null;
  return colorByValue.get(normalized)?.swatch ?? normalized;
}

/** An empty list means no color has been specified. Never guess from an item name or image. */
export function normalizeItemColors(colors: readonly string[]): string[] {
  const normalized: string[] = [];
  for (const value of colors) {
    const color = typeof value === 'string' ? normalizedColor(value) : null;
    if (!color) throw new Error('Geçerli bir renk seç veya #RRGGBB biçiminde bir renk kodu gir.');
    if (!normalized.includes(color)) normalized.push(color);
  }
  if (normalized.length > 5) throw new Error('En fazla 5 renk seçebilirsin.');
  return normalized;
}

type SearchableItem = Pick<
  WardrobeItem,
  'name' | 'category' | 'subcategory' | 'fit' | 'pattern' | 'length' | 'colors'
>;

function searchText(value: string): string {
  return value
    .normalize('NFC')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i');
}

/** Match every query word across the garment's explicit fields, including Turkish labels. */
export function itemMatchesSearch(item: SearchableItem, query: string): boolean {
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const fields = [
    item.name,
    item.category,
    CATEGORY_LABELS[item.category],
    item.subcategory,
    metadataLabel(SUBCATEGORY_OPTIONS[item.category], item.subcategory),
    item.fit,
    metadataLabel(FIT_OPTIONS, item.fit),
    item.pattern,
    metadataLabel(PATTERN_OPTIONS, item.pattern),
    item.length,
    metadataLabel(LENGTH_OPTIONS, item.length),
    ...item.colors,
    ...item.colors.map(colorLabel),
  ].map(searchText);
  return terms.every((term) => fields.some((field) => field.includes(term)));
}
