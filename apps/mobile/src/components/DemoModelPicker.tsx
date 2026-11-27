import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { DEMO_MODELS } from '@stylim/shared';
import { useAppStore } from '../state/store';
import { demoModelId, demoModelPortrait } from '../services/demo-assets';
import { palette } from './ui';

const SIZE = 46;
/** Face crop of the 1024 x 1536 canvas. */
const FACE = { x: 402, y: 105, width: 216 };
/** Example people for the demo wardrobe. Personal avatars never show this choice. */
export function DemoModelPicker({ compact }: { compact?: boolean }) {
  const store = useAppStore();
  const current = demoModelId(store.avatar?.assetUrl);
  if (store.mode !== 'demo' || !store.avatar || !current) return null;
  const scale = SIZE / FACE.width;
  return (
    <View style={[p.box, compact && { left: 12, top: 52 }]} accessibilityRole="radiogroup">
      {DEMO_MODELS.map((model) => {
        const source = demoModelPortrait(model.id);
        const active = model.id === current;
        return (
          <Pressable
            key={model.id}
            testID={`demo-${model.id}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            aria-checked={active}
            accessibilityLabel={`${model.name} seç`}
            onPress={() => store.selectDemoModel(model.id)}
            style={{ alignItems: 'center', gap: 4 }}
          >
            <View style={[p.face, active && { borderColor: palette.green, borderWidth: 2 }]}>
              {source && (
                <Image
                  source={source}
                  resizeMode="stretch"
                  style={{
                    position: 'absolute',
                    width: 1024 * scale,
                    height: 1536 * scale,
                    left: -FACE.x * scale,
                    top: -FACE.y * scale,
                  }}
                />
              )}
            </View>
            {!compact && (
              <Text style={{ fontSize: 10, color: active ? palette.green : palette.muted }}>
                {model.name}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}
const p = StyleSheet.create({
  box: { position: 'absolute', left: 26, top: 74, gap: 12, zIndex: 2 },
  face: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    overflow: 'hidden',
    backgroundColor: '#F4F3EC',
    borderWidth: 1,
    borderColor: '#D7D9CC',
  },
});
