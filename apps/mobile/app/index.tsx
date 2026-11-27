import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Glasses,
  Plus,
  Shirt,
  Shuffle,
  Sparkles,
  Sun,
  Footprints,
  SlidersHorizontal,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CATEGORY_SELECTION_KEYS,
  isReadyItem,
  type WardrobeCategory,
} from '@stylim/shared';
import { useAppStore } from '../src/state/store';
import { Avatar, Thumbnail } from '../src/components/Avatar';
import { DemoModelPicker } from '../src/components/DemoModelPicker';
import {
  Button,
  Chip,
  Empty,
  Heading,
  IconButton,
  NameSheet,
  Notice,
  palette,
  s,
  serif,
} from '../src/components/ui';
import { Onboarding, PlanSheet } from '../src/components/OutfitActions';
import { avatarFlow } from '../src/services/avatar-flow';
const categoryIcons = { TOP: Shirt, BOTTOM: ArrowDownUp, SHOES: Footprints, GLASSES: Glasses };
export default function Fitting() {
  const store = useAppStore();
  const avatarStatus = avatarFlow(store.avatar, store.jobs);
  const { width, height } = useWindowDimensions();
  const wide = width > 1220;
  const compact = width < 700;
  const stageHeight = Math.min(
    compact ? 520 : 640,
    Math.max(compact ? 360 : 400, height - (compact ? 350 : 320)),
  );
  const avatarHeight = stageHeight - 80;
  const router = useRouter();
  const [category, setCategory] = useState<WardrobeCategory>('TOP');
  const [save, setSave] = useState(false);
  const [plan, setPlan] = useState<string | null>(null);
  const [onboard, setOnboard] = useState(false);
  const [hint, setHint] = useState(false);
  const [notice, setNotice] = useState('');
  const available = store.items.filter(
    (i) => i.category === category && isReadyItem(i) && i.source === 'wardrobe',
  );
  const selected = store.items.find((i) => i.id === store.selection[CATEGORY_SELECTION_KEYS[category]]);
  const selectedIndex = available.findIndex((i) => i.id === selected?.id);
  const swipe = useCallback((cat: WardrobeCategory, d: 1 | -1) => {
    setCategory(cat);
    useAppStore.getState().cycle(cat, d);
  }, []);
  const notify = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(''), 3500);
  };
  return (
    <View style={[s.page, compact && { padding: 20, gap: 20 }]}>
      <Heading
        kicker="KENDİ STİLİNİN BAŞROLÜ"
        title="Bugün, hangi sen?"
        sub="Biraz karıştır. Biraz keşfet. Tamamen sen ol."
        action={<IconButton icon={CircleHelp} label="Kaydırma yardımı" onPress={() => setHint(!hint)} />}
      />
      {hint && (
        <Notice>
          Avatarın göz, üst, alt veya ayak bölgesini sağa / sola kaydır. İstersen kategori düğmeleri ve okları
          da kullanabilirsin. Yüz ve beden aynı kalır; yalnızca seçtiğin parça değişir.
        </Notice>
      )}
      <View style={[f.layout, !wide && { flexDirection: 'column' }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
          <View style={[f.room, { minHeight: stageHeight }]}>
            <View style={f.roomTop}>
              <View style={f.roomBadge}>
                <View style={f.greenDot} />
                <Text style={f.micro}>KİŞİSEL GİYİNME ODAN</Text>
              </View>
              <Text style={f.micro}>LOOK / 001</Text>
            </View>
            <View style={f.arch} />
            <View style={f.floor} />
            {avatarStatus.phase === 'ready' ? (
              <>
                <Avatar
                  baseAsset={store.avatar?.assetUrl}
                  avatarId={store.avatar?.id}
                  selection={store.selection}
                  items={store.items}
                  onSwipe={swipe}
                  style={{ height: avatarHeight, alignSelf: 'center', marginTop: 18 }}
                />
                <DemoModelPicker compact={compact} />
                <View style={[f.regions, { right: compact ? 12 : 26 }]}>
                  {(['GLASSES', 'TOP', 'BOTTOM', 'SHOES'] as WardrobeCategory[]).map((cat, i) => {
                    const Icon = categoryIcons[cat];
                    return (
                      <Pressable
                        key={cat}
                        accessibilityLabel={`${CATEGORY_LABELS[cat]} kategorisini seç`}
                        onPress={() => setCategory(cat)}
                        style={[
                          f.region,
                          { top: [40, 155, 320, 440][i] * (avatarHeight / 560) },
                          category === cat && { backgroundColor: palette.ink },
                        ]}
                      >
                        <Icon size={15} color={category === cat ? 'white' : palette.muted} />
                        {!compact && (
                          <Text style={{ fontSize: 10, color: category === cat ? 'white' : palette.muted }}>
                            {CATEGORY_LABELS[cat]}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>
                <View style={f.swipeHint}>
                  <ArrowLeft size={12} color={palette.muted} />
                  <Text style={{ fontSize: 10, color: palette.muted }}>Kaydır, kendini yeniden keşfet</Text>
                  <ArrowRight size={12} color={palette.muted} />
                </View>
              </>
            ) : (
              <View style={{ padding: 35, marginTop: 75 }}>
                <Empty
                  title={avatarStatus.title}
                  body={avatarStatus.description}
                  action={avatarStatus.actionLabel}
                  onPress={() => setOnboard(true)}
                />
              </View>
            )}
          </View>
          <View style={[f.actions, compact && { gap: 6 }]}>
            <Button
              small={compact}
              label="Karıştır"
              icon={Shuffle}
              onPress={() => {
                store.shuffle();
                notify('Yeni bir olasılık. Tamamen sen.');
              }}
              style={{ flex: 1 }}
              disabled={avatarStatus.phase !== 'ready'}
            />
            <Button
              small={compact}
              label="Kaydet"
              icon={Bookmark}
              onPress={() => setSave(true)}
              variant="outline"
              style={{ flex: 1 }}
            />
            <IconButton
              icon={CalendarDays}
              label="Bu kombini planla"
              disabled={store.busy || store.sessionExpired}
              onPress={() => {
                void store.saveOutfit().then((id) => {
                  if (id) setPlan(id);
                });
              }}
            />
            <IconButton
              icon={Check}
              label="Bugün giydim"
              disabled={store.busy || store.sessionExpired}
              onPress={() => {
                void store.markWorn().then((recorded) => {
                  if (recorded) notify('Bugünün stili kaydedildi.');
                });
              }}
            />
          </View>
          {!!notice && <Notice>{notice}</Notice>}
        </View>
        <View style={[f.rail, wide ? { width: 298 } : { width: '100%' }]}>
          <View style={f.piecesHeader}>
            <View>
              <Text style={f.panelTitle}>Kombinin parçaları</Text>
              <Text style={f.panelSub}>Küçük değişiklikler, yeni bir his.</Text>
            </View>
            <SlidersHorizontal size={16} color={palette.muted} />
          </View>
          <View style={f.categories}>
            {CATEGORIES.map((cat) => {
              const Icon = categoryIcons[cat];
              return (
                <Pressable
                  key={cat}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: category === cat }}
                  accessibilityLabel={CATEGORY_LABELS[cat]}
                  onPress={() => setCategory(cat)}
                  style={[f.category, category === cat && f.categoryActive]}
                >
                  <Icon size={18} color={category === cat ? palette.ink : palette.muted} />
                  <Text style={{ fontSize: 9, color: category === cat ? palette.ink : palette.muted }}>
                    {CATEGORY_LABELS[cat]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={f.selected}>
            <Text style={f.micro}>ŞU AN ÜZERİNDE</Text>
            <View style={f.selectedPreview}>
              {selected ? (
                <Thumbnail item={selected} size={130} />
              ) : (
                <Text style={s.caption}>Bu katman boş</Text>
              )}
            </View>
            <Text style={f.itemName}>{selected?.name || `${CATEGORY_LABELS[category]} seç`}</Text>
            <View style={f.controls}>
              <IconButton
                icon={ChevronLeft}
                label={`Önceki ${CATEGORY_LABELS[category]}`}
                onPress={() => swipe(category, -1)}
              />
              <View style={{ flexDirection: 'row', gap: 5 }}>
                {available.map((item, i) => (
                  <View
                    key={item.id}
                    style={[f.pageDot, i === selectedIndex && { backgroundColor: palette.green, width: 15 }]}
                  />
                ))}
              </View>
              <IconButton
                icon={ChevronRight}
                label={`Sonraki ${CATEGORY_LABELS[category]}`}
                onPress={() => swipe(category, 1)}
              />
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
            {available.map((item) => (
              <Pressable
                key={item.id}
                accessibilityLabel={`${item.name} dene`}
                onPress={() => store.selectItem(item.id)}
                style={[
                  f.miniItem,
                  selected?.id === item.id && { borderColor: palette.green, backgroundColor: '#F0F2E9' },
                ]}
              >
                <Thumbnail item={item} size={62} />
                {selected?.id === item.id && (
                  <View style={f.miniCheck}>
                    <Check size={9} color="white" />
                  </View>
                )}
              </Pressable>
            ))}
            <Pressable
              accessibilityLabel="Yeni kıyafet ekle"
              onPress={() => router.push('/wardrobe')}
              style={f.miniItem}
            >
              <Plus size={20} color={palette.muted} />
            </Pressable>
          </View>
          {category === 'GLASSES' && (
            <Chip
              label="Gözlüksüz"
              active={!store.selection.glassesId}
              onPress={() => store.clearCategory('GLASSES')}
            />
          )}
          <View style={s.divider} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Havaya göre kombin öner"
            onPress={() => {
              store.recommendWeather();
              notify('Havaya uygun parçalar seçildi.');
            }}
            style={f.weather}
          >
            <View style={s.row}>
              <View style={f.sun}>
                <Sun size={23} color="#B9904C" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: palette.ink }}>Günün ilhamı</Text>
                <Text style={{ fontSize: 10, color: palette.muted, marginTop: 5 }}>
                  {store.weather.temperature}° · Örnek hava durumu
                </Text>
              </View>
              <ArrowUpRightIcon />
            </View>
            <Text style={{ fontFamily: serif, fontSize: 17, color: palette.ink, lineHeight: 24 }}>
              Hafif katmanlar.{'\n'}Rahat bir başlangıç.
            </Text>
            <View style={s.row}>
              <Sparkles size={11} color={palette.green} />
              <Text style={{ fontSize: 10, color: palette.green }}>Kombini üzerimde gör</Text>
            </View>
          </Pressable>
          <Text style={f.footnote}>
            Her kaydırma anında. Hazır parçalarla{wide ? '\n' : ' '}sınırsız kombin, 0 AI Credits.
          </Text>
        </View>
      </View>
      <NameSheet
        visible={save}
        title="Bu hali sakla"
        onClose={() => setSave(false)}
        onSave={async (name) => {
          const id = await store.saveOutfit(name);
          if (id) notify('Kombinin kaydettiklerine eklendi.');
        }}
      />
      <PlanSheet
        key={plan || 'none'}
        visible={!!plan}
        outfitId={plan || undefined}
        onClose={() => setPlan(null)}
      />
      <Onboarding visible={onboard} onClose={() => setOnboard(false)} />
    </View>
  );
}
function ArrowUpRightIcon() {
  return <ArrowRight size={17} color={palette.green} style={{ transform: [{ rotate: '-35deg' }] }} />;
}
const f = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 28, alignItems: 'stretch' },
  room: {
    minHeight: 640,
    backgroundColor: '#EBEBE3',
    borderRadius: 22,
    overflow: 'hidden',
    position: 'relative',
    paddingTop: 15,
  },
  roomTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    zIndex: 2,
  },
  roomBadge: {
    backgroundColor: '#F6F7EF',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  greenDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.green },
  micro: { fontSize: 8, letterSpacing: 1.1, color: palette.muted },
  arch: {
    position: 'absolute',
    top: 65,
    left: '15%',
    width: '70%',
    height: '81%',
    backgroundColor: '#E2E3D8',
    borderRadius: 250,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    borderWidth: 1,
    borderColor: '#DADCCF',
  },
  floor: {
    position: 'absolute',
    width: '62%',
    left: '19%',
    height: 22,
    bottom: 45,
    borderRadius: '50%',
    backgroundColor: '#CACDBE50',
  },
  regions: { position: 'absolute', top: 70 },
  region: {
    position: 'absolute',
    right: 0,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    padding: 10,
    borderRadius: 20,
    backgroundColor: '#F7F7EFDD',
  },
  swipeHint: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rail: { gap: 19 },
  piecesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  panelTitle: { fontFamily: serif, fontSize: 22, color: palette.ink },
  panelSub: { fontSize: 10, color: palette.muted, marginTop: 7 },
  categories: { flexDirection: 'row', gap: 4, borderBottomWidth: 1, borderColor: palette.line },
  category: {
    flex: 1,
    alignItems: 'center',
    gap: 9,
    paddingBottom: 13,
    borderBottomWidth: 2,
    borderColor: 'transparent',
  },
  categoryActive: { borderColor: palette.green },
  selected: { alignItems: 'center', backgroundColor: '#EEEDE6', borderRadius: 15, padding: 18, gap: 5 },
  selectedPreview: { height: 121, alignItems: 'center', justifyContent: 'center' },
  itemName: { fontSize: 12, color: palette.ink, fontWeight: '600', textAlign: 'center' },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 7,
  },
  pageDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: '#CFD2C6' },
  miniItem: {
    width: 65,
    height: 67,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: '#F1F0E9',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  miniCheck: {
    position: 'absolute',
    right: 3,
    top: 3,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: palette.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weather: { backgroundColor: '#ECEFE4', borderRadius: 15, padding: 19, gap: 17 },
  sun: {
    width: 39,
    height: 39,
    backgroundColor: '#F6F2DB',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footnote: { textAlign: 'center', fontSize: 9, color: palette.muted, lineHeight: 16 },
});
