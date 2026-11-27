import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import {
  COLOR_OPTIONS,
  CATEGORY_LABELS,
  FIT_OPTIONS,
  LENGTH_OPTIONS,
  PATTERN_OPTIONS,
  SUBCATEGORY_OPTIONS,
  colorLabel,
  colorSwatch,
  metadataLabel,
  normalizeItemColors,
  type MetadataOption,
  type WardrobeItem,
} from '@stylim/shared';
import type { ItemEdit } from '../state/types';
import { Button, Chip, Field, Notice, palette, s } from './ui';

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly MetadataOption[];
  onChange: (value: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${metadataLabel(options, value)}`}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={[s.input, s.row, { justifyContent: 'space-between' }]}
      >
        <View style={{ gap: 5, flex: 1 }}>
          <Text style={s.fieldLabel}>{label}</Text>
          <Text style={s.text}>{metadataLabel(options, value)}</Text>
        </View>
        {expanded ? (
          <ChevronUp size={18} color={palette.muted} />
        ) : (
          <ChevronDown size={18} color={palette.muted} />
        )}
      </Pressable>
      {expanded && (
        <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
          {options.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              active={value === option.value}
              onPress={() => {
                onChange(option.value);
                setExpanded(false);
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}

export function GarmentEditor({
  item,
  busy,
  enabled,
  onSave,
  onCancel,
}: {
  item: WardrobeItem;
  busy: boolean;
  enabled: boolean;
  onSave: (patch: ItemEdit) => Promise<void>;
  onCancel: () => void;
}) {
  const [original] = useState(() => ({ ...item, colors: [...item.colors] }));
  const [name, setName] = useState(original.name);
  const [colors, setColors] = useState([...original.colors]);
  const [subcategory, setSubcategory] = useState(original.subcategory);
  const [fit, setFit] = useState(original.fit);
  const [pattern, setPattern] = useState(original.pattern);
  const [length, setLength] = useState(original.length);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const suggestion = item.metadataSuggestion;
  const sameCategory = suggestion?.category === item.category;
  const fillUnknown = () => {
    if (!suggestion || !sameCategory) return;
    if (!colors.length) setColors([...suggestion.colors]);
    if (!subcategory || subcategory === 'unknown') setSubcategory(suggestion.subcategory);
    if (!fit || fit === 'unknown') setFit(suggestion.fit);
    if (!pattern || pattern === 'unknown') setPattern(suggestion.pattern);
    if (!length || length === 'unknown') setLength(suggestion.length);
  };
  const addColor = (value: string) => {
    try {
      setColors(normalizeItemColors([...colors, value]));
      setCustom('');
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Renk eklenemedi.');
    }
  };
  const save = async () => {
    setError(null);
    const patch: ItemEdit = {};
    let submittedColors = colors;
    if (custom.trim()) {
      try {
        submittedColors = normalizeItemColors([...colors, custom]);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Renk eklenemedi.');
        return;
      }
    }
    if (!name.trim() || name.trim().length > 120) {
      setError('Parça adı 1–120 karakter arasında olmalı.');
      return;
    }
    if (name.trim() !== original.name) patch.name = name.trim();
    // Submit only edited fields so legacy/custom values and background changes remain intact.
    if (JSON.stringify(submittedColors) !== JSON.stringify(original.colors)) patch.colors = submittedColors;
    if (subcategory !== original.subcategory) patch.subcategory = subcategory;
    if (fit !== original.fit) patch.fit = fit;
    if (pattern !== original.pattern) patch.pattern = pattern;
    if (length !== original.length) patch.length = length;
    if (!Object.keys(patch).length) {
      onCancel();
      return;
    }
    await onSave(patch);
  };
  return (
    <View style={{ gap: 20 }}>
      {suggestion && (
        <Notice>
          <Text style={s.fieldLabel}>Fotoğraftan bilgi önerileri</Text>
          <Text style={s.text}>Bu bilgiler hatalı olabilir. Kaydetmeden önce fotoğrafınla karşılaştır.</Text>
          {!sameCategory ? (
            <Text style={s.text}>
              {suggestion.category
                ? `Fotoğraf ${CATEGORY_LABELS[suggestion.category]} olarak yorumlandı; seçtiğin kategoriyle uyuşmuyor.`
                : 'Fotoğraftaki parça türü net anlaşılmadı.'}{' '}
              Kategoriyi kontrol et; bu öneriler forma uygulanmaz.
            </Text>
          ) : (
            <View style={{ gap: 10 }}>
              <Text style={s.text}>
                {metadataLabel(SUBCATEGORY_OPTIONS[item.category], suggestion.subcategory)} ·{' '}
                {suggestion.colors.map(colorLabel).join(', ') || 'Renk belirtilmedi'}
              </Text>
              <Text style={s.text}>
                {metadataLabel(PATTERN_OPTIONS, suggestion.pattern)} ·{' '}
                {metadataLabel(FIT_OPTIONS, suggestion.fit)} ·{' '}
                {metadataLabel(LENGTH_OPTIONS, suggestion.length)}
              </Text>
              <Button label="Boş bilgileri önerilerle doldur" small variant="outline" onPress={fillUnknown} />
              {!!suggestion.name && (
                <>
                  <Text style={s.text}>Ad önerisi: {suggestion.name}</Text>
                  <Button
                    label="Önerilen adı kullan"
                    small
                    variant="outline"
                    onPress={() => setName(suggestion.name!)}
                  />
                </>
              )}
            </View>
          )}
        </Notice>
      )}
      {item.metadataAnalysis === 'unavailable' && (
        <Notice>
          Fotoğraftan bilgi önerisi alınamadı. Hazırlanmış görseli kullanabilir, bilgileri elle girebilirsin.
        </Notice>
      )}
      <Text style={s.text}>
        Bu bilgiler dolabını düzenlemene ve parçalarını bulmana yardımcı olur. Kaydetmek AI kredisi kullanmaz;
        hazırlanmış görsel aynı kalır.
      </Text>
      <Field label="Parça adı" value={name} onChangeText={setName} />
      <Choice
        label="Tür"
        value={subcategory}
        options={SUBCATEGORY_OPTIONS[item.category]}
        onChange={setSubcategory}
      />
      <View style={{ gap: 12 }}>
        <Text style={s.fieldLabel}>Renkler · en fazla 5</Text>
        <View style={[s.row, { flexWrap: 'wrap', gap: 10 }]}>
          {COLOR_OPTIONS.map((option) => {
            const selected = colors.includes(option.value);
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityLabel={`Renk: ${option.label}`}
                accessibilityState={{ selected }}
                onPress={() =>
                  selected
                    ? setColors(colors.filter((value) => value !== option.value))
                    : addColor(option.value)
                }
                style={{
                  width: 42,
                  height: 42,
                  padding: 4,
                  borderRadius: 21,
                  borderWidth: selected ? 2 : 1,
                  borderColor: selected ? palette.ink : palette.line,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    borderRadius: 18,
                    backgroundColor: option.swatch,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {selected && (
                    <View style={{ backgroundColor: palette.white, borderRadius: 10, padding: 1 }}>
                      <Check size={14} color={palette.ink} />
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
        {colors.length ? (
          <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>
            {colors.map((value, index) => (
              <Pressable
                key={`${index}:${value}`}
                accessibilityRole="button"
                accessibilityLabel={`${colorLabel(value)} rengini kaldır`}
                onPress={() => setColors(colors.filter((_, i) => i !== index))}
                style={[s.chip, s.row, { gap: 8, paddingHorizontal: 10 }]}
              >
                <View
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: colorSwatch(value) ?? palette.paper,
                    borderWidth: 1,
                    borderColor: palette.line,
                  }}
                />
                <Text style={s.caption}>{colorLabel(value)} ×</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={s.caption}>Renk belirtilmedi.</Text>
        )}
        <Field label="Özel renk kodu" value={custom} onChangeText={setCustom} placeholder="#425c4b" />
        {!!custom.trim() && (
          <Button label="Rengi ekle" small variant="outline" onPress={() => addColor(custom)} />
        )}
      </View>
      <Choice label="Desen" value={pattern} options={PATTERN_OPTIONS} onChange={setPattern} />
      <Choice label="Kesim" value={fit} options={FIT_OPTIONS} onChange={setFit} />
      <Choice label="Boy" value={length} options={LENGTH_OPTIONS} onChange={setLength} />
      {error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
      {!enabled && <Notice>Bilgileri kaydetmek için bağlantının yeniden kurulması gerekiyor.</Notice>}
      <Button
        label="Değişiklikleri kaydet"
        icon={Check}
        disabled={busy || !enabled || !name.trim()}
        onPress={() => {
          void save();
        }}
      />
      <Button label="Vazgeç" variant="ghost" disabled={busy} onPress={onCancel} />
    </View>
  );
}
