import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useAppStore } from '../state/store';
import { Button, Chip, Field, Notice, s } from './ui';

type Target = { kind: 'avatar' | 'item'; id: string };
export function PreparationFeedback({ target }: { target: Target }) {
  const store = useAppStore();
  const record = target.kind === 'avatar' ? store.avatar : store.items.find((item) => item.id === target.id);
  if (!record || record.id !== target.id || record.processingStatus !== 'READY') return null;
  return (
    <FeedbackContent key={`${store.mode}:${store.user?.id}:${target.kind}:${target.id}`} target={target} />
  );
}
function FeedbackContent({ target }: { target: Target }) {
  const store = useAppStore();
  const record = target.kind === 'avatar' ? store.avatar : store.items.find((item) => item.id === target.id);
  const review = record?.qualityReview;
  const [editing, setEditing] = useState(false);
  const [verdict, setVerdict] = useState<'accepted' | 'needs_work'>(review?.verdict ?? 'accepted');
  const [note, setNote] = useState(review?.note ?? '');
  const [error, setError] = useState('');
  const online = store.mode !== 'api' || (store.apiOnline && !store.sessionExpired);
  const open = () => {
    setVerdict(review?.verdict ?? 'accepted');
    setNote(review?.note ?? '');
    setError('');
    setEditing(true);
  };
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.fieldLabel}>Sonuç değerlendirmen</Text>
      {review && (
        <Notice>
          <Text style={s.text}>
            {review.verdict === 'accepted' ? 'Bu sonucu uygun buldun.' : 'Bu sonuç için sorun notu bıraktın.'}
          </Text>
          {!!review.note && <Text style={s.text}>{review.note}</Text>}
          <Text style={s.caption}>{new Date(review.reviewedAt).toLocaleDateString('tr-TR')}</Text>
        </Notice>
      )}
      {!editing ? (
        <Button
          label={review ? 'Değerlendirmeyi düzenle' : 'Sonucu değerlendir'}
          small
          variant="outline"
          onPress={open}
        />
      ) : (
        <>
          <Text style={s.text}>
            {target.kind === 'avatar'
              ? 'Yüz, beden oranları ve duruşu kaynak fotoğrafınla karşılaştır.'
              : 'Renk, desen, kenarlar ve avatar üzerindeki hizalamayı kontrol et.'}
          </Text>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            <Chip
              label="Uygun buldum"
              active={verdict === 'accepted'}
              onPress={() => setVerdict('accepted')}
            />
            <Chip
              label="Sorun var"
              active={verdict === 'needs_work'}
              onPress={() => setVerdict('needs_work')}
            />
          </View>
          <Field
            label="Değerlendirme notu"
            value={note}
            onChangeText={setNote}
            multiline
            placeholder="Örneğin: Renk doğru, sol kol kenarında taşma var."
          />
          <Text style={s.caption}>{note.trim().length}/600 · İsteğe bağlı</Text>
          <Text style={s.caption}>
            Bu senin değerlendirme kaydın. Kaydetmek görseli değiştirmez, yeni hazırlama başlatmaz ve kredi
            kullanmaz.
          </Text>
          {!online && <Notice>Değerlendirmeyi kaydetmek için yeniden bağlanmalısın.</Notice>}
          {!!error && (
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
          )}
          <Button
            label="Değerlendirmeyi kaydet"
            disabled={store.busy || !online || note.trim().length > 600}
            onPress={() => {
              setError('');
              void store.reviewPreparation(target, verdict, note).then(() => {
                const problem = useAppStore.getState().error;
                if (problem) setError(problem);
                else setEditing(false);
              });
            }}
          />
          <Button
            label="Değerlendirmeden vazgeç"
            variant="ghost"
            disabled={store.busy}
            onPress={() => setEditing(false)}
          />
        </>
      )}
    </View>
  );
}
