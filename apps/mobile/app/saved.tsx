import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  CalendarDays,
  FolderPlus,
  Heart,
  Plus,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react-native';
import type { Outfit } from '@stylim/shared';
import { useAppStore } from '../src/state/store';
import { Avatar } from '../src/components/Avatar';
import {
  Button,
  Chip,
  Empty,
  Heading,
  IconButton,
  NameSheet,
  palette,
  s,
  Sheet,
  serif,
} from '../src/components/ui';
import { PlanSheet } from '../src/components/OutfitActions';
export default function Saved() {
  const store = useAppStore();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const [tab, setTab] = useState<'all' | 'favorites' | 'lookbooks'>('all');
  const [newBook, setNewBook] = useState(false);
  const [book, setBook] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [addBook, setAddBook] = useState(false);
  const activeBook = store.lookbooks.find((b) => b.id === book);
  const outfit = store.outfits.find((o) => o.id === detail);
  const filtered = store.outfits.filter((o) =>
    tab === 'favorites' ? o.favorite : book ? activeBook?.outfitIds?.includes(o.id) : true,
  );
  const [feedback, setFeedback] = useState('');
  const renderCard = (o: Outfit) => (
    <Pressable
      key={o.id}
      accessibilityLabel={`${o.name} kombinini aç`}
      onPress={() => {
        setDetail(o.id);
        setFeedback('');
      }}
      style={[v.card, { width: compact ? '47.4%' : width > 1450 ? '23%' : '30.9%' }]}
    >
      <View style={v.art}>
        <Avatar
          baseAsset={store.avatar?.assetUrl}
          avatarId={store.avatar?.id}
          selection={o}
          items={store.items}
          style={{ height: compact ? 250 : 310 }}
        />
        <View style={v.heart}>
          <IconButton
            icon={Heart}
            label={`${o.name} favori`}
            active={!!o.favorite}
            onPress={() => {
              void store.toggleOutfitFavorite(o.id);
            }}
          />
        </View>
      </View>
      <View style={v.info}>
        <Text style={v.cardTitle}>{o.name}</Text>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={s.caption}>
            {
              Object.values({
                top: o.topId,
                bottom: o.bottomId,
                shoes: o.shoesId,
                glasses: o.glassesId,
              }).filter(Boolean).length
            }{' '}
            parça
          </Text>
          <ArrowRight size={15} color={palette.green} />
        </View>
      </View>
    </Pressable>
  );
  return (
    <View style={[s.page, compact && { padding: 20 }]}>
      <Heading
        kicker="YENİDEN GİYMEK İSTEYECEĞİN HALLERİN"
        title="Kaydettiklerim"
        sub="İyi hissettiren kombinlerine küçük bir yer ayır."
        action={<IconButton icon={FolderPlus} label="Yeni lookbook" onPress={() => setNewBook(true)} />}
      />
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Chip
          label="Tüm kombinler"
          active={tab === 'all' && !book}
          onPress={() => {
            setTab('all');
            setBook(null);
          }}
        />
        <Chip
          label="Favoriler"
          active={tab === 'favorites'}
          onPress={() => {
            setTab('favorites');
            setBook(null);
          }}
        />
        <Chip
          label="Lookbook’lar"
          active={tab === 'lookbooks'}
          onPress={() => {
            setTab('lookbooks');
            setBook(null);
          }}
        />
      </View>
      {tab === 'lookbooks' && !book ? (
        <>
          <View style={[v.grid, compact && { gap: 12 }]}>
            {store.lookbooks.map((b) => {
              const cover =
                store.outfits.find((o) => o.id === b.coverOutfitId) ||
                store.outfits.find((o) => b.outfitIds?.includes(o.id));
              return (
                <Pressable
                  key={b.id}
                  onPress={() => setBook(b.id)}
                  style={[v.book, { width: compact ? '100%' : '47.5%' }]}
                >
                  <View
                    style={{
                      height: 210,
                      backgroundColor: '#E9EADD',
                      alignItems: 'center',
                      overflow: 'hidden',
                    }}
                  >
                    {cover ? (
                      <Avatar
                        baseAsset={store.avatar?.assetUrl}
                        avatarId={store.avatar?.id}
                        selection={cover}
                        items={store.items}
                        style={{ height: 280 }}
                      />
                    ) : (
                      <FolderPlus size={42} color={palette.green} style={{ marginTop: 75 }} />
                    )}
                  </View>
                  <View style={v.info}>
                    <Text style={{ fontFamily: serif, fontSize: 24, color: palette.ink }}>{b.name}</Text>
                    <Text style={s.caption}>{b.outfitIds?.length || 0} kombin · Kişisel koleksiyonun</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {!store.lookbooks.length && (
            <Empty
              title="Kendi stil hikâyen"
              body="İş, hafta sonu veya tatil. Kombinlerini sana anlamlı gelen koleksiyonlarda buluştur."
              action="İlk lookbook’u oluştur"
              onPress={() => setNewBook(true)}
            />
          )}
          <Button label="Yeni lookbook" icon={Plus} variant="outline" onPress={() => setNewBook(true)} />
        </>
      ) : (
        <>
          {book && (
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Text style={{ fontFamily: serif, fontSize: 25, color: palette.ink }}>{activeBook?.name}</Text>
              <IconButton
                icon={Trash2}
                label="Lookbook'u sil"
                onPress={() => {
                  void store.deleteLookbook(book).then(() => setBook(null));
                }}
              />
            </View>
          )}
          {filtered.length ? (
            <View style={[v.grid, compact && { gap: 12 }]}>{filtered.map(renderCard)}</View>
          ) : (
            <Empty
              title={tab === 'favorites' ? 'Kalbinde yeri olanlar' : 'Henüz bir kombin yok.'}
              body={
                book
                  ? 'Bir kayıtlı kombini açıp bu lookbook’a ekleyebilirsin.'
                  : 'Giyinme odasında sevdiğin bir halini kaydet. Sonra tek dokunuşla yeniden giy.'
              }
              action="Giyinme odasına git"
              onPress={() => router.push('/')}
            />
          )}
        </>
      )}
      <NameSheet
        visible={newBook}
        onClose={() => setNewBook(false)}
        title="Yeni bir stil hikâyesi"
        onSave={(name) => store.createLookbook(name)}
      />
      <Sheet
        visible={!!outfit}
        onClose={() => {
          setDetail(null);
          setAddBook(false);
        }}
        title={outfit?.name || 'Kombin'}
      >
        {outfit && (
          <>
            <View
              style={{ height: 330, alignItems: 'center', backgroundColor: palette.paper, borderRadius: 16 }}
            >
              <Avatar
                baseAsset={store.avatar?.assetUrl}
                avatarId={store.avatar?.id}
                selection={outfit}
                items={store.items}
                style={{ height: 330 }}
              />
            </View>
            <Button
              label="Tekrar giy"
              icon={ArrowRight}
              onPress={() => {
                store.loadOutfit(outfit.id);
                setDetail(null);
                router.push('/');
              }}
            />
            <View style={s.row}>
              <Button
                label="Planla"
                icon={CalendarDays}
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => {
                  setDetail(null);
                  setPlan(outfit.id);
                }}
              />
              <Button
                label="Lookbook’a ekle"
                icon={FolderPlus}
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => setAddBook(!addBook)}
              />
            </View>
            {addBook && (
              <View style={{ gap: 10 }}>
                {store.lookbooks.length ? (
                  store.lookbooks.map((b) => (
                    <Button
                      key={b.id}
                      variant={b.outfitIds?.includes(outfit.id) ? 'soft' : 'outline'}
                      label={`${b.name}${b.outfitIds?.includes(outfit.id) ? ' ✓' : ''}`}
                      onPress={() => {
                        void store.addToLookbook(b.id, outfit.id);
                      }}
                    />
                  ))
                ) : (
                  <Text style={s.caption}>Önce üstteki klasör düğmesinden bir lookbook oluştur.</Text>
                )}
              </View>
            )}
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <View style={s.row}>
                <IconButton
                  icon={Heart}
                  label="Favorilere ekle"
                  active={!!outfit.favorite}
                  onPress={() => {
                    void store.toggleOutfitFavorite(outfit.id);
                  }}
                />
                <IconButton
                  icon={ThumbsUp}
                  label="Bu kombini beğendim"
                  onPress={() => {
                    void store
                      .feedbackOutfit('LIKE', outfit.id)
                      .then(() => setFeedback('Tercihin kaydedildi.'));
                  }}
                />
                <IconButton
                  icon={ThumbsDown}
                  label="Bu kombin bana uygun değil"
                  onPress={() => {
                    void store
                      .feedbackOutfit('DISLIKE', outfit.id)
                      .then(() => setFeedback('Tercihin kaydedildi.'));
                  }}
                />
              </View>
              <IconButton
                icon={Trash2}
                label="Kombini sil"
                onPress={() => {
                  void store.deleteOutfit(outfit.id).then(() => setDetail(null));
                }}
              />
            </View>
            {!!feedback && <Text style={s.caption}>{feedback}</Text>}
            {book && (
              <Button
                label="Bu lookbook’tan çıkar"
                icon={X}
                variant="ghost"
                onPress={() => {
                  void store.removeFromLookbook(book, outfit.id).then(() => setDetail(null));
                }}
              />
            )}
          </>
        )}
      </Sheet>
      <PlanSheet
        key={plan || 'none'}
        visible={!!plan}
        outfitId={plan || undefined}
        onClose={() => setPlan(null)}
      />
    </View>
  );
}
const v = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  card: {
    borderRadius: 17,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: 'white',
  },
  art: { backgroundColor: '#E9EADF', alignItems: 'center', paddingTop: 10, position: 'relative' },
  heart: { position: 'absolute', right: 7, top: 7 },
  info: { padding: 18, gap: 12 },
  cardTitle: { fontFamily: serif, fontSize: 19, color: palette.ink },
  book: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: palette.line,
    backgroundColor: 'white',
    overflow: 'hidden',
  },
});
