import React, { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Image,
  Text,
  Animated,
  PanResponder,
  Platform,
  StyleSheet,
  View,
  type ImageSourcePropType,
  type ViewStyle,
} from 'react-native';
import Svg, { ClipPath, Defs, Image as SvgImage, Path, SvgXml } from 'react-native-svg';
import {
  getLayers,
  planLayers,
  type OutfitSelection,
  type WardrobeCategory,
  type WardrobeItem,
} from '@stylim/shared';
import { readPreparedAsset, type PreparedAsset } from '../services/assets';
import { demoCatalogId, demoItemSource, demoModelLayers } from '../services/demo-assets';
import { DEMO_LAYOUT, type DemoPlacement } from '../services/demo-layout';

type RenderableAsset =
  PreparedAsset | { kind: 'bundled'; source: ImageSourcePropType; placements?: DemoPlacement[] };
function prepared(item: WardrobeItem): RenderableAsset | null {
  const source = demoItemSource(item);
  const id = demoCatalogId(item);
  if (source && id) return { kind: 'bundled', source, placements: DEMO_LAYOUT[id].patches };
  return readPreparedAsset(item.processedAsset);
}
const AssetImage = memo(function AssetImage({
  asset,
  clip,
}: {
  asset: RenderableAsset | null;
  clip?: string | null;
}) {
  const clipId = `clip-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  if (!asset) return null;
  if (clip && asset.kind === 'raster')
    return (
      <Svg width="100%" height="100%" viewBox="0 0 1024 1536">
        <Defs>
          <ClipPath id={clipId}>
            <Path d={clip} />
          </ClipPath>
        </Defs>
        <SvgImage href={{ uri: asset.uri }} width={1024} height={1536} clipPath={`url(#${clipId})`} />
      </Svg>
    );
  if (asset.kind === 'bundled' && asset.placements) {
    return (
      <>
        {asset.placements.map(({ source, target }, index) => (
          <View
            key={index}
            style={{
              position: 'absolute',
              overflow: 'hidden',
              left: `${(target.x / 1024) * 100}%`,
              top: `${(target.y / 1536) * 100}%`,
              width: `${(target.width / 1024) * 100}%`,
              height: `${(target.height / 1536) * 100}%`,
            }}
          >
            <Image
              source={asset.source}
              resizeMode="stretch"
              style={{
                position: 'absolute',
                width: `${(1024 / source.width) * 100}%`,
                height: `${(1536 / source.height) * 100}%`,
                left: `${(-source.x / source.width) * 100}%`,
                top: `${(-source.y / source.height) * 100}%`,
              }}
            />
          </View>
        ))}
      </>
    );
  }
  return asset.kind === 'svg' ? (
    <SvgXml xml={asset.xml.replace(/ data-item-id="[^"]*"/g, '')} width="100%" height="100%" />
  ) : (
    <Image
      source={asset.kind === 'bundled' ? asset.source : { uri: asset.uri }}
      style={{ width: '100%', height: '100%' }}
      resizeMode="contain"
    />
  );
});
const BaseLayer = memo(function BaseLayer({
  baseAsset,
  source,
  clip,
}: {
  baseAsset?: string;
  source: ImageSourcePropType | null;
  clip: string | null;
}) {
  return (
    <AssetImage
      asset={source ? { kind: 'bundled', source } : baseAsset ? readPreparedAsset(baseAsset) : null}
      clip={clip}
    />
  );
});
const ClothingLayer = memo(function ClothingLayer({
  item,
  reduced,
  source,
  clip,
}: {
  item: WardrobeItem;
  reduced: boolean;
  source?: ImageSourcePropType;
  clip?: string;
}) {
  const opacity = useRef(new Animated.Value(1)).current;
  const asset = useMemo<RenderableAsset | null>(
    () => (source ? { kind: 'bundled', source } : prepared(item)),
    [item, source],
  );
  // Pieces prepared for a bundled person swap at once: a fade would show the body through them.
  const still = reduced || !!source || !!item.layer;
  useEffect(() => {
    opacity.setValue(still ? 1 : 0.35);
    Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [item.id, opacity, still]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity, pointerEvents: 'none' }]}>
      <AssetImage asset={asset} clip={clip} />
    </Animated.View>
  );
});
export function Avatar({
  selection,
  items,
  onSwipe,
  style,
  baseAsset,
  avatarId,
  accessibilityLabel = 'Avatar ve seçili kıyafet katmanları',
}: {
  selection: OutfitSelection;
  items: WardrobeItem[];
  onSwipe?: (category: WardrobeCategory, direction: 1 | -1) => void;
  style?: ViewStyle;
  baseAsset?: string;
  avatarId?: string;
  accessibilityLabel?: string;
}) {
  const [height, setHeight] = useState(500);
  const [reduced, setReduced] = useState(false);
  const region = useRef<WardrobeCategory>('TOP');
  const selected = getLayers(selection, items);
  const plan = planLayers(selected, avatarId);
  const layers = selected.filter((item) => !plan.hidden.has(item.id));
  const model = demoModelLayers(baseAsset, layers);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  useEffect(() => {
    for (const item of layers) {
      const list = items.filter((i) => i.category === item.category && i.processingStatus === 'READY');
      const idx = list.findIndex((i) => i.id === item.id);
      for (const delta of [-1, 1]) {
        const next = list[(idx + delta + list.length) % list.length];
        if (next) prepared(next);
      }
    }
  }, [layers, items]);
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e, g) =>
          !!onSwipe && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
        onPanResponderGrant: (e) => {
          const y = e.nativeEvent.locationY / height;
          region.current = y < 0.235 ? 'GLASSES' : y < 0.51 ? 'TOP' : y < 0.87 ? 'BOTTOM' : 'SHOES';
        },
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) > 32) onSwipe?.(region.current, g.dx < 0 ? 1 : -1);
        },
      }),
    [height, onSwipe],
  );
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[{ aspectRatio: 2 / 3, position: 'relative' }, style]}
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      {...pan.panHandlers}
    >
      <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]}>
        <BaseLayer baseAsset={baseAsset} source={model?.base ?? null} clip={model ? null : plan.base} />
      </View>
      {layers.map((item) => (
        <ClothingLayer
          key={item.category}
          item={item}
          reduced={reduced}
          source={model?.pieces.get(item.id)}
          clip={model ? undefined : plan.clips.get(item.id)}
        />
      ))}
    </View>
  );
}
export const Thumbnail = memo(function Thumbnail({ item, size = 88 }: { item: WardrobeItem; size?: number }) {
  const source = demoItemSource(item);
  const id = demoCatalogId(item);
  const crop = id ? DEMO_LAYOUT[id].crop : { x: 0, y: 0, width: 1024, height: 1536 };
  const scale = Math.min(size / crop.width, size / crop.height);
  const asset = source ? null : readPreparedAsset(item.thumbnail);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {source ? (
        <View style={{ width: crop.width * scale, height: crop.height * scale, overflow: 'hidden' }}>
          <Image
            source={source}
            resizeMode="stretch"
            style={{
              position: 'absolute',
              width: 1024 * scale,
              height: 1536 * scale,
              left: -crop.x * scale,
              top: -crop.y * scale,
            }}
          />
        </View>
      ) : asset ? (
        <AssetImage asset={asset} />
      ) : (
        <Text style={{ color: '#8c9387', fontSize: 24 }}>—</Text>
      )}
    </View>
  );
});
