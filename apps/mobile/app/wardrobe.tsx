import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Heart,
  Plus,
  Search,
  X,
  ArrowRight,
  Trash2,
  ExternalLink,
  Pencil,
  Sparkles,
  RefreshCw,
} from 'lucide-react-native';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  FIT_OPTIONS,
  PATTERN_OPTIONS,
  LENGTH_OPTIONS,
  SUBCATEGORY_OPTIONS,
  colorLabel,
  colorSwatch,
  metadataLabel,
  isReadyItem,
  type WardrobeCategory,
  type WardrobeItem,
} from '@stylim/shared';
import { PREPARATION_COST, useAppStore } from '../src/state/store';
import { GarmentEditor } from '../src/components/GarmentEditor';
import { GarmentUpload } from '../src/components/GarmentUpload';
import { PreparationQueue } from '../src/components/PreparationQueue';
import { GarmentReview } from '../src/components/GarmentReview';
import { garmentFlow } from '../src/services/garment-flow';
import {
  filterWardrobe,
  REVIEW_FILTERS,
  reviewState,
  type ReviewFilter,
} from '../src/services/wardrobe-filter';
import { Thumbnail } from '../src/components/Avatar';
import {
  Button,
  Chip,
  Empty,
  Field,
  Heading,
  IconButton,
  Notice,
  palette,
  s,
  SectionTitle,
  Sheet,
} from '../src/components/ui';
export default function Wardrobe() {
  const store = useAppStore();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const [tab, setTab] = useState<'wardrobe' | 'wishlist'>('wardrobe');
  const [cat, setCat] = useState<WardrobeCategory | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('ALL');
  const [showReviews, setShowReviews] = useState(false);
  const [upload, setUpload] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<WardrobeCategory>('TOP');
  const [addedNotice, setAddedNotice] = useState(false);
  const { items, counts: reviewCounts } = filterWardrobe(store.items, {
    source: tab,
    category: cat,
    search,
    favoritesOnly,
    review: reviewFilter,
  });
  const filtered = cat !== 'ALL' || !!search.trim() || favoritesOnly || reviewFilter !== 'ALL';
  const clearFilters = () => {
    setSearch('');
    setCat('ALL');
    setFavoritesOnly(false);
    setReviewFilter('ALL');
  };
  const item = store.items.find((i) => i.id === detail);
  const itemFlow = item ? garmentFlow(item, store.jobs) : null;
  const connectionReady = store.mode !== 'api' || (store.apiOnline && !!store.capabilities);
  const avatarReady = store.avatar?.processingStatus === 'READY' && !!store.avatar.assetUrl;
  const openUpload = (category: WardrobeCategory = cat === 'ALL' ? 'TOP' : cat) => {
    store.clearError();
    setUploadCategory(category);
    setUpload(true);
  };
  const openDetail = (i: WardrobeItem) => {
    setDetail(i.id);
    setEdit(false);
    setDeleting(false);
    store.clearError();
  };
  return (
    <View style={[s.page, compact && { padding: 20 }]}>
      <Heading
        kicker="SENİN PARÇALARIN, SENİN HİKÂYEN"
        title="Dolabım"
        sub={`${store.items.filter((i) => i.source === 'wardrobe').length} parça, sayısız ihtimal.`}
        action={<Button small={compact} label="Parça ekle" icon={Plus} onPress={() => openUpload()} />}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Chip label="Dolabımdakiler" active={tab === 'wardrobe'} onPress={() => setTab('wardrobe')} />
        <Chip label="İstek listem" active={tab === 'wishlist'} onPress={() => setTab('wishlist')} />
      </View>
      <PreparationQueue onOpen={openDetail} />
      {addedNotice && (
        <Notice>
          Seçimin dolabına eklendi. Hazır bir parçayı açıp üzerinde deneyebilirsin.
          <Button label="Tamam" small variant="ghost" onPress={() => setAddedNotice(false)} />
        </Notice>
      )}
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Chip label="Tümü" active={cat === 'ALL'} onPress={() => setCat('ALL')} />
        {CATEGORIES.map((c) => (
          <Chip key={c} label={CATEGORY_LABELS[c]} active={cat === c} onPress={() => setCat(c)} />
        ))}
      </View>
      <View style={w.search}>
        <Search size={17} color={palette.muted} />
        <View style={{ flex: 1 }}>
          <Field
            label="Parçalarında ara"
            value={search}
            onChangeText={setSearch}
            placeholder="Keten, siyah, sneaker…"
          />
        </View>
      </View>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Chip label="Favorilerim" active={favoritesOnly} onPress={() => setFavoritesOnly(!favoritesOnly)} />
        <Chip
          label={
            reviewFilter === 'ALL'
              ? 'Değerlendirmeler'
              : `Değerlendirme: ${REVIEW_FILTERS.find((filter) => filter.value === reviewFilter)!.label}`
          }
          active={showReviews || reviewFilter !== 'ALL'}
          onPress={() => setShowReviews(!showReviews)}
        />
      </View>
      {showReviews && (
        <View style={{ gap: 10 }}>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {REVIEW_FILTERS.map((filter) => (
              <Chip
                key={filter.value}
                label={`${filter.label} · ${reviewCounts[filter.value]}`}
                active={reviewFilter === filter.value}
                onPress={() => setReviewFilter(filter.value)}
              />
            ))}
          </View>
          <Text style={s.caption}>
            Değerlendirmeler hazır sonuçlara bıraktığın kişisel notlardır. Hazırlama hataları kuyrukta
            gösterilir.
          </Text>
        </View>
      )}
      {filtered && (
        <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
          <Text accessibilityLiveRegion="polite" style={s.caption}>
            {items.length} parça gösteriliyor
          </Text>
          <Button label="Tüm filtreleri temizle" small variant="ghost" onPress={clearFilters} />
        </View>
      )}
      {items.length === 0 ? (
        store.items.some((value) => value.source === tab) ? (
          <Empty
            title="Aradığın parça görünmüyor"
            body="Farklı bir renk, tür veya parça adı deneyebilir ya da filtreleri temizleyebilirsin."
            action="Filtreleri temizle"
            onPress={clearFilters}
          />
        ) : (
          <Empty
            title={tab === 'wishlist' ? 'Aklında kalan parçalar' : 'Bir parça ile başlar.'}
            body={
              tab === 'wishlist'
                ? 'Beğendiğin bir parçayı ekle, dolabındakilerle dene.'
                : 'Bir fotoğraf yükle veya demo bir parça ekle. Yeni kombinlerin seni bekliyor.'
            }
            action="İlk parçanı ekle"
            onPress={() => openUpload()}
          />
        )
      ) : (
        <View style={[w.grid, compact && { gap: 12 }]}>
          {items.map((i) => (
            <Pressable
              key={i.id}
              accessibilityLabel={`${i.name} detayları`}
              onPress={() => openDetail(i)}
              style={[w.item, { width: compact ? '47.5%' : width > 1400 ? '22.9%' : '30.9%' }]}
            >
              <View style={w.itemArt}>
                <Thumbnail item={i} size={compact ? 128 : 168} />
                <View style={w.favorite}>
                  <IconButton
                    icon={Heart}
                    label={`${i.name} favori`}
                    active={!!i.favorite}
                    onPress={() => {
                      void store.toggleItemFavorite(i.id);
                    }}
                  />
                </View>
                {!isReadyItem(i) && (
                  <View style={w.status}>
                    <Text style={{ fontSize: 9, color: palette.green }}>
                      {garmentFlow(i, store.jobs).label}
                    </Text>
                  </View>
                )}
                {isReadyItem(i) && (reviewState(i) === 'accepted' || reviewState(i) === 'needs_work') && (
                  <View style={w.status}>
                    <Text style={{ fontSize: 10, color: palette.ink }}>
                      {reviewState(i) === 'accepted' ? 'Uygun buldun' : 'Sorun notun var'}
                    </Text>
                  </View>
                )}
              </View>
              <View style={w.itemInfo}>
                <Text numberOfLines={1} style={{ fontSize: 12, color: palette.ink, fontWeight: '600' }}>
                  {i.name}
                </Text>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={{ fontSize: 10, color: palette.muted }}>
                    {CATEGORY_LABELS[i.category]}
                    {i.fit && i.fit !== 'unknown' ? ` · ${metadataLabel(FIT_OPTIONS, i.fit)}` : ''}
                  </Text>
                  <View
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      backgroundColor: colorSwatch(i.colors[0] ?? '') ?? 'transparent',
                      borderWidth: 1,
                      borderColor: '#00000010',
                    }}
                  />
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <GarmentUpload
        visible={upload}
        source={tab}
        initialCategory={uploadCategory}
        onClose={() => setUpload(false)}
        onAdded={(id) => {
          setUpload(false);
          clearFilters();
          setAddedNotice(!id);
          const added = useAppStore.getState().items.find((value) => value.id === id);
          if (added) openDetail(added);
        }}
      />
      <Sheet
        visible={!!item}
        onClose={() => setDetail(null)}
        title={edit ? 'Parçanı düzenle' : item?.name || ''}
        contentKey={`${item?.id}:${edit ? 'edit' : 'detail'}`}
      >
        {item && (
          <>
            {!edit &&
              (isReadyItem(item) && avatarReady && store.avatar ? (
                <GarmentReview
                  key={item.id}
                  item={item}
                  avatar={store.avatar}
                  selection={store.selection}
                  items={store.items}
                />
              ) : (
                <View
                  style={{
                    backgroundColor: palette.paper,
                    borderRadius: 16,
                    alignItems: 'center',
                    padding: 15,
                  }}
                >
                  <Thumbnail item={item} size={180} />
                </View>
              ))}
            {edit ? (
              <GarmentEditor
                key={`${store.mode}:${store.user?.id}:${item.id}`}
                item={item}
                busy={store.busy}
                enabled={connectionReady && !store.sessionExpired}
                onCancel={() => {
                  setEdit(false);
                  store.clearError();
                }}
                onSave={async (patch) => {
                  await store.updateItem(item.id, patch);
                  if (!useAppStore.getState().error) setEdit(false);
                }}
              />
            ) : (
              <>
                {item.metadataSuggestion && (
                  <Notice>
                    Fotoğraftan çıkarılan bilgi önerileri hazır. Düzenle bölümünde inceleyip kullanabilirsin.
                  </Notice>
                )}
                <View style={{ gap: 9 }}>
                  <SectionTitle aside={itemFlow?.label}>{CATEGORY_LABELS[item.category]}</SectionTitle>
                  <Text style={s.text}>
                    Tür: {metadataLabel(SUBCATEGORY_OPTIONS[item.category], item.subcategory)}
                  </Text>
                  <Text style={s.text}>
                    Renk: {item.colors.length ? item.colors.map(colorLabel).join(', ') : 'Belirtilmedi'}
                  </Text>
                  <Text style={s.text}>
                    Kesim: {metadataLabel(FIT_OPTIONS, item.fit)} · Desen:{' '}
                    {metadataLabel(PATTERN_OPTIONS, item.pattern)} · Boy:{' '}
                    {metadataLabel(LENGTH_OPTIONS, item.length)}
                  </Text>
                  <Text style={s.caption}>
                    {
                      store.wearLogs.filter((log) => {
                        const outfit = log.selection || store.outfits.find((o) => o.id === log.outfitId);
                        return outfit && Object.values(outfit).includes(item.id);
                      }).length
                    }{' '}
                    kez giyildi
                  </Text>
                </View>
                {itemFlow?.phase === 'unavailable' && (
                  <Notice>
                    Hazır parça görseli bu cihazda bulunamadı. Sunucuyla eşitleyerek tekrar indirebilirsin;
                    yeni hazırlama veya kredi kullanımı olmaz.
                  </Notice>
                )}
                {!avatarReady && store.avatar?.processingStatus === 'READY' && (
                  <Notice>
                    Üzerinde denemek için Profilim bölümünden hazır avatar görselini yeniden indir.
                  </Notice>
                )}
                {(itemFlow?.phase === 'queued' || itemFlow?.phase === 'processing') && (
                  <Notice>
                    Bu parçanın hazırlığı sürüyor. Hazır olduğunda buradan üzerinde deneyebilirsin; beklerken
                    dolabındaki diğer parçaları kullanabilirsin.
                  </Notice>
                )}
                {itemFlow?.phase === 'failed' && (
                  <>
                    <Notice>
                      {itemFlow.job?.error ||
                        item.processingError ||
                        'Bu parça hazırlanamadı. Fotoğrafını gözden geçirip tekrar deneyebilirsin.'}
                    </Notice>
                    {itemFlow.canRetry ? (
                      <Button
                        label={`Yeniden hazırla · ${PREPARATION_COST} AI Credit`}
                        icon={RefreshCw}
                        disabled={
                          store.busy || !connectionReady || !avatarReady || store.credits < PREPARATION_COST
                        }
                        onPress={() => {
                          void store.retryJob(itemFlow.job!.id);
                        }}
                      />
                    ) : (
                      <Text style={s.caption}>
                        Bu işlem yeniden denenemiyor. Yeni bir fotoğraf ve güncel işleme izniyle
                        başlayabilirsin.
                      </Text>
                    )}
                    {store.capabilities?.externalProcessing && (
                      <Text style={s.caption}>
                        Yeniden deneme, OpenAI sağlayıcısında yeni işlem ücreti oluşturabilir.
                      </Text>
                    )}
                    <Button
                      label="Başka fotoğraf ekle"
                      variant="outline"
                      disabled={store.busy}
                      onPress={() => {
                        setDetail(null);
                        setTab(item.source);
                        openUpload(item.category);
                      }}
                    />
                  </>
                )}
                {store.avatar?.processingStatus !== 'READY' && item.processingStatus !== 'READY' && (
                  <Notice>Bu parçayı denemeye hazırlamak için önce profilinden avatarını hazırla.</Notice>
                )}
                {item.source === 'wishlist' ? (
                  <>
                    {itemFlow?.phase !== 'failed' && (
                      <Button
                        label={
                          item.processingStatus === 'READY'
                            ? 'Üzerimde dene'
                            : 'Denemeye hazırla · 1 AI Credit'
                        }
                        icon={Sparkles}
                        disabled={
                          store.busy ||
                          !avatarReady ||
                          itemFlow?.phase === 'unavailable' ||
                          item.processingStatus === 'PROCESSING' ||
                          item.processingStatus === 'QUEUED' ||
                          (item.processingStatus !== 'READY' &&
                            (!connectionReady || store.credits < PREPARATION_COST))
                        }
                        onPress={() => {
                          void store.tryWishlist(item.id).then(() => {
                            if (
                              !useAppStore.getState().error &&
                              useAppStore.getState().items.find((i) => i.id === item.id)?.processingStatus ===
                                'READY'
                            ) {
                              store.selectItem(item.id);
                              setDetail(null);
                              router.push('/');
                            }
                          });
                        }}
                      />
                    )}
                    <Button
                      label="Satın aldım · Dolabıma taşı"
                      variant="outline"
                      icon={ArrowRight}
                      disabled={store.busy || item.processingStatus !== 'READY' || !connectionReady}
                      onPress={() => {
                        void store.moveToWardrobe(item.id).then(() => {
                          if (!useAppStore.getState().error) {
                            setDetail(null);
                            setTab('wardrobe');
                          }
                        });
                      }}
                    />
                    {item.sourceUrl && (
                      <Button
                        label="Ürün sayfasını aç"
                        icon={ExternalLink}
                        variant="ghost"
                        onPress={() => {
                          if (/^https?:\/\//i.test(item.sourceUrl || ''))
                            void Linking.openURL(item.sourceUrl!);
                        }}
                      />
                    )}
                  </>
                ) : (
                  <Button
                    label="Üzerimde dene"
                    icon={ArrowRight}
                    disabled={!isReadyItem(item) || !avatarReady}
                    onPress={() => {
                      store.selectItem(item.id);
                      router.push('/');
                      setDetail(null);
                    }}
                  />
                )}
                <View style={s.row}>
                  <Button
                    label="Düzenle"
                    icon={Pencil}
                    variant="outline"
                    style={{ flex: 1 }}
                    onPress={() => {
                      store.clearError();
                      setEdit(true);
                    }}
                  />
                  <IconButton icon={Trash2} label="Parçayı sil" onPress={() => setDeleting(true)} />
                </View>
                {deleting && (
                  <Notice>
                    Bu parça dolabından ve kayıtlı kombinlerinin ilgili katmanından kaldırılacak.
                    <View style={[s.row, { marginTop: 12 }]}>
                      <Button
                        label="Sil"
                        small
                        icon={Trash2}
                        onPress={() => {
                          void store.deleteItem(item.id).then(() => {
                            if (!useAppStore.getState().error) setDetail(null);
                          });
                        }}
                      />
                      <Button
                        label="Vazgeç"
                        small
                        variant="outline"
                        icon={X}
                        onPress={() => setDeleting(false)}
                      />
                    </View>
                  </Notice>
                )}
              </>
            )}
            {!!store.error && (
              <Text accessibilityRole="alert" style={s.error}>
                {store.error}
              </Text>
            )}
            {store.mode === 'api' &&
              (store.error ||
                !connectionReady ||
                itemFlow?.phase === 'unavailable' ||
                itemFlow?.phase === 'queued' ||
                itemFlow?.phase === 'processing') && (
                <Button
                  label={itemFlow?.phase === 'unavailable' ? 'Hazır görseli indir' : 'Durumu yenile'}
                  variant="outline"
                  disabled={store.busy || store.syncing || store.sessionExpired}
                  onPress={() => {
                    void store.sync();
                  }}
                />
              )}
          </>
        )}
      </Sheet>
    </View>
  );
}
const w = StyleSheet.create({
  search: { flexDirection: 'row', gap: 14, alignItems: 'center', maxWidth: 430 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  item: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: 'white',
  },
  itemArt: {
    height: 210,
    backgroundColor: '#EDEDE5',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  favorite: { position: 'absolute', right: 8, top: 8 },
  status: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F6F7EF',
  },
  itemInfo: { padding: 15, gap: 10 },
});
