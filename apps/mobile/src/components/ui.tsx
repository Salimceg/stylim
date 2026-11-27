import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { X, ArrowRight, Plus, type LucideIcon } from 'lucide-react-native';

export const palette = {
  ink: '#252923',
  muted: '#81867D',
  green: '#687B58',
  sage: '#E7EDDF',
  paper: '#F7F6F2',
  white: '#FFFFFF',
  line: '#E6E6DD',
  sand: '#ECE9E1',
  orange: '#BA704E',
  red: '#A7443B',
};
export const serif = Platform.OS === 'android' ? 'serif' : 'Georgia';
export function Label({ children }: { children: React.ReactNode }) {
  return <Text style={s.label}>{children}</Text>;
}
export function Heading({
  title,
  sub,
  kicker,
  action,
}: {
  title: string;
  sub?: string;
  kicker?: string;
  action?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  return (
    <View style={s.heading}>
      <View style={{ flex: 1 }}>
        {kicker && <Label>{kicker}</Label>}
        <Text
          accessibilityRole="header"
          style={[s.title, width < 700 && { fontSize: 31, letterSpacing: -0.7 }]}
        >
          {title}
        </Text>
        {sub && <Text style={s.subtitle}>{sub}</Text>}
      </View>
      {action}
    </View>
  );
}
export function Button({
  label,
  onPress,
  icon: Icon,
  variant = 'dark',
  disabled = false,
  small = false,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  variant?: 'dark' | 'outline' | 'soft' | 'ghost';
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const color = variant === 'dark' ? 'white' : palette.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        variant === 'dark'
          ? s.dark
          : variant === 'outline'
            ? s.outline
            : variant === 'soft'
              ? s.soft
              : s.ghost,
        small && { paddingVertical: 10, paddingHorizontal: 14, minHeight: 40 },
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.7 },
        style,
      ]}
    >
      {Icon && <Icon size={small ? 16 : 18} color={color} strokeWidth={1.7} />}
      <Text style={[s.buttonText, { color }, small && { fontSize: 12 }]}>{label}</Text>
    </Pressable>
  );
}
export function IconButton({
  icon: Icon,
  label,
  onPress,
  active = false,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.iconButton,
        active && { backgroundColor: palette.sage },
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.6 },
      ]}
    >
      <Icon size={20} color={active ? palette.green : palette.ink} strokeWidth={1.6} />
    </Pressable>
  );
}
export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={onPress}
      style={[s.chip, active && s.chipActive]}
    >
      <Text style={[s.chipText, active && { color: 'white' }]}>{label}</Text>
    </Pressable>
  );
}
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline,
  disabled = false,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'decimal-pad';
  multiline?: boolean;
  disabled?: boolean;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        editable={!disabled}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#999D93"
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        multiline={multiline}
        style={[s.input, multiline && { minHeight: 90, textAlignVertical: 'top' }]}
      />
    </View>
  );
}
export function Sheet({
  visible,
  onClose,
  title,
  children,
  contentKey,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  contentKey?: string;
}) {
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Pencereyi kapat" />
        <View accessibilityViewIsModal style={s.sheet}>
          <View style={s.sheetHeader}>
            <Text style={{ fontFamily: serif, fontSize: 27, color: palette.ink }}>{title}</Text>
            <IconButton icon={X} label="Kapat" onPress={onClose} />
          </View>
          <ScrollView
            key={contentKey}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 20, paddingBottom: 12 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
export function NameSheet({
  visible,
  onClose,
  title,
  label = 'İsim',
  initial = '',
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  label?: string;
  initial?: string;
  onSave: (value: string) => void | Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <Field label={label} value={value} onChangeText={setValue} placeholder="Kendine özel bir isim ver" />
      <Button
        label="Kaydet"
        disabled={!value.trim()}
        onPress={() => {
          void Promise.resolve(onSave(value.trim())).then(() => {
            setValue('');
            onClose();
          });
        }}
        icon={ArrowRight}
      />
    </Sheet>
  );
}
export function Empty({
  title,
  body,
  action,
  onPress,
}: {
  title: string;
  body: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Plus size={24} color={palette.green} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyBody}>{body}</Text>
      {action && onPress && <Button label={action} onPress={onPress} variant="outline" />}
    </View>
  );
}
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <View style={s.notice}>
      {React.Children.map(children, (child, index) =>
        typeof child === 'string' || typeof child === 'number' ? (
          <Text key={index} style={{ fontSize: 12, color: palette.green, lineHeight: 19 }}>
            {child}
          </Text>
        ) : (
          child
        ),
      )}
    </View>
  );
}
export function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: string }) {
  return (
    <View style={s.sectionRow}>
      <Text style={s.sectionTitle}>{children}</Text>
      {aside && <Text style={s.caption}>{aside}</Text>}
    </View>
  );
}
export const s = StyleSheet.create({
  page: { padding: 32, gap: 28, paddingBottom: 48 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 4 },
  label: {
    fontSize: 10,
    letterSpacing: 2.6,
    fontWeight: '700',
    color: palette.green,
    textTransform: 'uppercase',
    marginBottom: 12,
  },
  title: { fontFamily: serif, fontSize: 39, color: palette.ink, letterSpacing: -1 },
  subtitle: { fontSize: 13, color: palette.muted, lineHeight: 21, marginTop: 10 },
  button: {
    minHeight: 48,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  dark: { backgroundColor: palette.ink },
  outline: { borderWidth: 1, borderColor: palette.line, backgroundColor: palette.white },
  soft: { backgroundColor: palette.sage },
  ghost: { backgroundColor: 'transparent' },
  buttonText: { fontSize: 13, fontWeight: '600', letterSpacing: 0.1 },
  iconButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 21,
    backgroundColor: '#FFFFFFB0',
  },
  chip: {
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 30,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: palette.white,
  },
  chipActive: { backgroundColor: palette.ink, borderColor: palette.ink },
  chipText: { fontSize: 12, color: palette.muted, fontWeight: '500' },
  fieldLabel: { fontSize: 12, color: palette.ink, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 10,
    padding: 14,
    fontSize: 14,
    color: palette.ink,
    backgroundColor: '#FAFAF7',
    minHeight: 48,
  },
  backdrop: {
    flex: 1,
    backgroundColor: '#20261F65',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    backgroundColor: palette.white,
    borderRadius: 24,
    padding: 26,
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    gap: 20,
    boxShadow: '0 20px 80px #00000020',
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  empty: {
    padding: 44,
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 20,
    backgroundColor: palette.white,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: palette.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: serif, fontSize: 24, color: palette.ink, textAlign: 'center' },
  emptyBody: { fontSize: 13, lineHeight: 21, color: palette.muted, textAlign: 'center', maxWidth: 360 },
  notice: { backgroundColor: '#EEF2E9', padding: 14, borderRadius: 12 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  sectionTitle: { fontSize: 17, fontFamily: serif, color: palette.ink },
  caption: { fontSize: 11, color: palette.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: {
    backgroundColor: palette.white,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 18,
    padding: 22,
    gap: 16,
  },
  divider: { height: 1, backgroundColor: palette.line },
  error: { color: palette.red, fontSize: 13, lineHeight: 20 },
  text: { fontSize: 13, color: palette.ink, lineHeight: 21 },
});
