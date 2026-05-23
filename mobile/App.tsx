import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { useFonts } from 'expo-font';
import type { Session } from '@supabase/supabase-js';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { createContext, type MutableRefObject, type ReactNode, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { confirmScan, createProductFromScan, deleteProduct, getProductReferences, getScanPreviewUri, scanProduct, updateProduct } from './src/lib/api';
import { supabase } from './src/lib/supabase';
import type { PriceVariant, Product, ProductCategory, ProductReference, ScanCandidate, ScanResponse, Shop, ShopRole } from './src/types';

type ViewName = 'home' | 'camera' | 'products' | 'categories' | 'create' | 'scan-results' | 'price';
type CameraPurpose = 'lookup' | 'product-create' | 'product-supplement';
type CreateReferenceScan = { previewUri?: string; scanId: string };
const productPageSize = 20;

const palette = {
  accent: '#b84e1c',
  border: '#d4dde3',
  canvas: '#f2f5f6',
  canvasStrong: '#e8eef1',
  ink: '#15202b',
  inkSoft: '#526170',
  primary: '#0f6a5b',
  primaryDark: '#0b4f45',
  primarySoft: '#dcefe9',
  white: '#ffffff',
};

const font = {
  bold: 'Inter_700Bold',
  extraBold: 'Inter_800ExtraBold',
  medium: 'Inter_500Medium',
  regular: 'Inter_400Regular',
  semiBold: 'Inter_600SemiBold',
};

const KeyboardScrollContext = createContext<(offset: number) => void>(() => {});

function useKeyboardScrollTo(focusScrollY?: number) {
  const scrollTo = useContext(KeyboardScrollContext);

  return () => {
    if (focusScrollY === undefined) {
      return;
    }
    scrollTo(focusScrollY);
  };
}

const formatPrice = (value: number) =>
  new Intl.NumberFormat('vi-VN', {
    currency: 'VND',
    maximumFractionDigits: 0,
    style: 'currency',
  }).format(value);

const formatMoneyInput = (value: string | number) => {
  const digits = String(value).replace(/\D/g, '');
  return digits ? new Intl.NumberFormat('vi-VN').format(Number(digits)) : '';
};

const parseMoneyInput = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : Number.NaN;
};

function Button({
  label,
  onPress,
  tone = 'primary',
  disabled = false,
  compact = false,
  icon,
}: {
  compact?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'quiet' | 'danger';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        styles[`button_${tone}`],
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? (
        <Ionicons
          color={tone === 'quiet' ? palette.primaryDark : palette.white}
          name={icon}
          size={compact ? 18 : 20}
        />
      ) : null}
      <Text style={[styles.buttonText, tone === 'quiet' && styles.quietText]}>{label}</Text>
    </Pressable>
  );
}

function IconButton({
  accessibilityLabel,
  disabled = false,
  icon,
  onPress,
}: {
  accessibilityLabel: string;
  disabled?: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
    >
      <Ionicons color={palette.primaryDark} name={icon} size={22} />
    </Pressable>
  );
}

function Field({
  label,
  onChangeText,
  placeholder,
  required = false,
  value,
  keyboardType = 'default',
  secureTextEntry = false,
  helper,
  multiline = false,
  focusScrollY,
}: {
  focusScrollY?: number;
  helper?: string;
  keyboardType?: 'default' | 'email-address' | 'numeric';
  label: string;
  multiline?: boolean;
  onChangeText: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  secureTextEntry?: boolean;
  value: string;
}) {
  const handleFocus = useKeyboardScrollTo(focusScrollY);

  return (
    <View style={styles.field}>
      <RequiredLabel label={label} required={required} />
      <TextInput
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        autoCorrect={keyboardType !== 'email-address' && !secureTextEntry}
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        onFocus={handleFocus}
        placeholder={placeholder}
        placeholderTextColor="#738191"
        secureTextEntry={secureTextEntry}
        style={[styles.input, multiline && styles.inputMultiline]}
        value={value}
      />
      {helper ? <Text style={styles.fieldHelper}>{helper}</Text> : null}
    </View>
  );
}

function RequiredLabel({
  label,
  required = false,
  variant = 'field',
}: {
  label: string;
  required?: boolean;
  variant?: 'field' | 'section';
}) {
  return (
    <View style={styles.requiredLabelRow}>
      <Text style={variant === 'section' ? styles.sectionTitle : styles.fieldLabel}>{label}</Text>
      {required ? <Text style={[styles.requiredMark, variant === 'section' && styles.requiredMarkSection]}>*</Text> : null}
    </View>
  );
}

function CategorySelect({
  categories,
  focusScrollY,
  onChange,
  required = false,
  value,
}: {
  categories: ProductCategory[];
  focusScrollY?: number;
  onChange: (category: string) => void;
  required?: boolean;
  value: string;
}) {
  const [open, setOpen] = useState(false);
  const handleFocus = useKeyboardScrollTo(focusScrollY);

  return (
    <View style={styles.field}>
      <RequiredLabel label="Danh mục" required={required} />
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          handleFocus();
          setOpen((current) => !current);
        }}
        style={({ pressed }) => [styles.selectField, pressed && styles.pressed]}
      >
        <Text numberOfLines={1} style={[styles.selectText, !value && styles.selectPlaceholder]}>
          {value || 'Chọn danh mục'}
        </Text>
        <Ionicons color={palette.inkSoft} name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      {open ? (
        <View style={styles.selectMenu}>
          <ScrollView
            contentContainerStyle={styles.selectMenuContent}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            showsVerticalScrollIndicator={categories.length > 5}
            style={styles.selectMenuScroll}
          >
            {categories.length ? categories.map((item) => {
              const selected = value === item.name;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    onChange(item.name);
                    setOpen(false);
                  }}
                  style={({ pressed }) => [styles.selectOption, selected && styles.selectOptionSelected, pressed && styles.pressed]}
                >
                  <Text style={[styles.selectOptionText, selected && styles.categoryTextSelected]}>{item.name}</Text>
                  {selected ? <Ionicons color={palette.primaryDark} name="checkmark" size={18} /> : null}
                </Pressable>
              );
            }) : <Text style={styles.fieldHelper}>Chưa có danh mục cho cửa hàng này.</Text>}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function MoneyField({
  focusScrollY,
  label,
  onChangeText,
  required = false,
  value,
}: {
  focusScrollY?: number;
  label: string;
  onChangeText: (value: string) => void;
  required?: boolean;
  value: string;
}) {
  const amount = parseMoneyInput(value);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const handleFocus = useKeyboardScrollTo(focusScrollY);
  const quickAmounts = Number.isFinite(amount) && amount > 0
    ? [...new Set([amount * 100, amount * 1000, amount * 10000])]
    : [];

  return (
    <View style={styles.field}>
      <RequiredLabel label={label} required={required} />
      <View style={styles.moneyInputShell}>
        <TextInput
          keyboardType="numeric"
          onFocus={handleFocus}
          onChangeText={(nextValue) => {
            setShowSuggestions(true);
            onChangeText(formatMoneyInput(nextValue));
          }}
          placeholder="0"
          placeholderTextColor="#738191"
          style={[styles.input, styles.moneyInput]}
          value={value}
        />
        <Text style={styles.moneySuffix}>đ</Text>
      </View>
      <Text style={styles.fieldHelper}>
        {Number.isFinite(amount) ? `Số tiền sẽ lưu: ${formatPrice(amount)}` : 'Nhập số tiền, ví dụ 25.000 đ.'}
      </Text>
      {showSuggestions && quickAmounts.length ? (
        <View style={styles.moneySuggestions}>
          {quickAmounts.map((quickAmount) => (
            <Pressable
              accessibilityRole="button"
              key={quickAmount}
              onPress={() => {
                setShowSuggestions(false);
                onChangeText(formatMoneyInput(quickAmount));
                Keyboard.dismiss();
              }}
              style={({ pressed }) => [styles.moneySuggestion, pressed && styles.pressed]}
            >
              <Text style={styles.moneySuggestionText}>{formatPrice(quickAmount)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function variantDraftsComplete(variants: Array<{ label: string; price: string }>) {
  return variants.every((variant) => variant.label.trim() && Number.isFinite(parseMoneyInput(variant.price)));
}

function VariantDraftRow({
  focusBase,
  inputRef,
  index,
  onLabel,
  onPrice,
  onRemove,
  variant,
}: {
  focusBase: number;
  index: number;
  inputRef?: (input: TextInput | null) => void;
  onLabel: (label: string) => void;
  onPrice: (price: string) => void;
  onRemove: () => void;
  variant: { label: string; price: string };
}) {
  const scrollToFocused = useContext(KeyboardScrollContext);
  const focusOffset = focusBase + index * 58;
  const handleFocus = () => scrollToFocused(focusOffset);

  return (
    <View style={styles.variantTableRow}>
      <TextInput
        ref={inputRef}
        scrollEnabled={false}
        onChangeText={onLabel}
        onFocus={handleFocus}
        onPressIn={handleFocus}
        placeholder="500ml"
        placeholderTextColor="#738191"
        style={[styles.variantTableInput, styles.variantRuleColumn]}
        value={variant.label}
      />
      <TextInput
        keyboardType="numeric"
        scrollEnabled={false}
        onChangeText={onPrice}
        onFocus={handleFocus}
        onPressIn={handleFocus}
        placeholder="0"
        placeholderTextColor="#738191"
        style={[styles.variantTableInput, styles.variantPriceColumn, styles.variantPriceInput]}
        value={variant.price}
      />
      <Pressable
        accessibilityLabel={`Bỏ quy cách ${index + 1}`}
        onPress={onRemove}
        style={({ pressed }) => [styles.variantRemove, pressed && styles.pressed]}
      >
        <Ionicons color={palette.inkSoft} name="close" size={18} />
      </Pressable>
    </View>
  );
}

function KeyboardSafeScrollView({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const scrollRef = useRef<ScrollView>(null);

  function scrollToFocused(offset: number) {
    setTimeout(() => {
      scrollRef.current?.scrollTo({ animated: true, y: offset });
    }, Platform.OS === 'android' ? 280 : 140);
  }

  return (
    <KeyboardScrollContext.Provider value={scrollToFocused}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 54 : -72}
        style={styles.keyboardArea}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[styles.page, styles.keyboardPage]}
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          ref={scrollRef}
        >
          {children}
        </ScrollView>
        {footer}
      </KeyboardAvoidingView>
    </KeyboardScrollContext.Provider>
  );
}

function ProgressBar({ progress }: { progress: number }) {
  const percent = Math.min(100, Math.max(0, Math.round(progress)));

  return (
    <View style={styles.progressBlock}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${percent}%` }]} />
      </View>
      <Text style={styles.progressText}>{percent}%</Text>
    </View>
  );
}

function StatusPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'accent' | 'neutral' | 'primary';
}) {
  return (
    <View style={[styles.statusPill, styles[`statusPill_${tone}`]]}>
      <Text style={[styles.statusPillText, tone === 'accent' && styles.statusPillTextAccent]}>{label}</Text>
    </View>
  );
}

function ScreenLead({
  eyebrow,
  subtitle,
  title,
}: {
  eyebrow?: string;
  subtitle?: string;
  title: string;
}) {
  return (
    <View style={styles.screenLead}>
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.leadText}>{subtitle}</Text> : null}
    </View>
  );
}

function OperationModal({
  message,
  phase,
}: {
  message: string;
  phase: 'loading' | 'success';
}) {
  return (
    <Modal animationType="fade" transparent visible>
      <View style={styles.operationBackdrop}>
        <View style={styles.operationModal}>
          {phase === 'loading' ? (
            <ActivityIndicator color={palette.primary} size="large" />
          ) : (
            <Ionicons color={palette.primary} name="checkmark-circle" size={40} />
          )}
          <Text style={styles.operationTitle}>{phase === 'loading' ? 'Đang xử lý' : 'Thành công'}</Text>
          <Text style={styles.operationMessage}>{message}</Text>
        </View>
      </View>
    </Modal>
  );
}

function AuthScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(mode: 'login' | 'signup') {
    setLoading(true);
    const result =
      mode === 'login'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setLoading(false);

    if (result.error) {
      Alert.alert('Không đăng nhập được', result.error.message);
      return;
    }

    if (mode === 'signup' && !result.data.session) {
      Alert.alert('Kiểm tra email', 'Tài khoản đã tạo. Hãy xác nhận email nếu Supabase yêu cầu.');
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.auth}>
      <View style={styles.authHeader}>
        <Text style={styles.brand}>GrocerySmart</Text>
        <Text style={styles.authTitle}>Quét sản phẩm, xem giá, cập nhật quầy hàng.</Text>
      </View>
      <View style={styles.authForm}>
        <Field keyboardType="email-address" label="Email" onChangeText={setEmail} placeholder="ban@cuahang.vn" value={email} />
        <Field label="Mật khẩu" onChangeText={setPassword} placeholder="Nhập mật khẩu" secureTextEntry value={password} />
        {loading ? <ActivityIndicator color={palette.primary} /> : null}
        <View style={styles.formActions}>
          <Button disabled={loading} icon="log-in-outline" label="Đăng nhập" onPress={() => submit('login')} />
          <Button disabled={loading} label="Tạo tài khoản chủ tiệm" onPress={() => submit('signup')} tone="quiet" />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function ShopSetup({ onReady }: { onReady: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  async function createShop() {
    if (!name.trim()) {
      Alert.alert('Thiếu tên cửa hàng');
      return;
    }

    setLoading(true);
    const { error } = await supabase.rpc('create_shop', { shop_name: name.trim() });
    setLoading(false);

    if (error) {
      Alert.alert('Không tạo được cửa hàng', error.message);
      return;
    }

    await onReady();
  }

  return (
    <View style={styles.page}>
      <ScreenLead
        eyebrow="Thiết lập"
        subtitle="Tạo quầy hàng để lưu sản phẩm, giá bán và dữ liệu nhận diện ảnh."
        title="Tạo cửa hàng đầu tiên"
      />
      <Field label="Tên cửa hàng" onChangeText={setName} placeholder="Tạp hóa nhà mình" value={name} />
      <View style={styles.primaryAction}>
        <Button disabled={loading} icon="storefront-outline" label="Tạo cửa hàng" onPress={createShop} />
      </View>
    </View>
  );
}

function CameraScreen({
  mode = 'lookup',
  onBack,
  onScan,
}: {
  mode?: 'lookup' | 'reference';
  onBack: () => void;
  onScan: (uri: string) => Promise<void>;
}) {
  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [capturedUri, setCapturedUri] = useState<string>();
  const [searchProgress, setSearchProgress] = useState(0);
  const [torch, setTorch] = useState(false);

  useEffect(() => {
    if (!busy || !capturedUri) {
      return;
    }

    setSearchProgress((current) => Math.max(current, 8));
    const interval = setInterval(() => {
      setSearchProgress((current) => {
        if (current >= 92) {
          return current;
        }

        const nextStep = current < 48 ? 7 : current < 76 ? 4 : 2;
        return Math.min(92, current + nextStep);
      });
    }, 260);

    return () => clearInterval(interval);
  }, [busy, capturedUri]);

  async function capture() {
    if (!cameraRef.current || !cameraReady) {
      Alert.alert('Camera chua san sang', 'Doi camera mo xong roi chup lai.');
      return;
    }

    setBusy(true);
    setSearchProgress(4);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.36 });
      if (photo?.uri) {
        setCameraReady(false);
        setCapturedUri(photo.uri);
        await onScan(photo.uri);
        setSearchProgress(100);
      }
    } catch (error) {
      Alert.alert('Khong chup duoc anh', (error as Error).message);
    } finally {
      setBusy(false);
      setCapturedUri(undefined);
      setSearchProgress(0);
    }
  }

  if (!permission) {
    return <ActivityIndicator style={styles.center} />;
  }

  if (!permission.granted) {
    return (
      <View style={styles.page}>
        <ScreenLead
          eyebrow="Camera"
          subtitle="GrocerySmart cần camera để chụp mặt sản phẩm và tra giá từ dữ liệu cửa hàng."
          title="Cần quyền camera"
        />
        <View style={styles.formActions}>
          <Button icon="camera-outline" label="Cho phép camera" onPress={requestPermission} />
          <Button icon="arrow-back" label="Quay lại" onPress={onBack} tone="quiet" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.cameraPage}>
      {capturedUri ? (
        <Image source={{ uri: capturedUri }} style={styles.capturedPhoto} />
      ) : (
        <CameraView
          autofocus={Platform.OS === 'web' ? 'on' : undefined}
          enableTorch={torch}
          onCameraReady={() => setCameraReady(true)}
          onMountError={(event) => Alert.alert('Khong mo duoc camera', event.message)}
          ref={cameraRef}
          style={styles.camera}
        />
      )}
      <View style={styles.cameraOverlay}>
        {busy && capturedUri ? (
          <View style={styles.searchingPhoto}>
            <ActivityIndicator color="#fff" size="large" />
            <Text style={styles.searchingTitle}>{mode === 'reference' ? 'Đang lưu ảnh' : 'Đang tìm sản phẩm'}</Text>
            <Text style={styles.searchingText}>
              {mode === 'reference' ? 'Tạo ảnh nhận diện cho sản phẩm mới' : 'Đối chiếu ảnh vừa chụp với dữ liệu cửa hàng'}
            </Text>
            <ProgressBar progress={searchProgress} />
          </View>
        ) : null}
        {!capturedUri ? (
          <View style={styles.cameraHint}>
            <Text style={styles.cameraHintTitle}>Đặt sản phẩm ở giữa khung</Text>
            <Text style={styles.cameraHintText}>Đưa sản phẩm gần camera, giữ nhãn rõ và chỉ để một sản phẩm trong khung.</Text>
          </View>
        ) : <View />}
        <View style={styles.cameraActions}>
          <IconButton accessibilityLabel="Quay lại" disabled={busy} icon="arrow-back" onPress={onBack} />
          <Pressable disabled={busy || !cameraReady} onPress={capture} style={[styles.shutter, !cameraReady && styles.disabled]}>
            {busy ? <ActivityIndicator color="#fff" /> : <View style={styles.shutterCore} />}
          </Pressable>
          <IconButton
            accessibilityLabel={torch ? 'Tắt đèn' : 'Bật đèn'}
            disabled={busy}
            icon={torch ? 'flash' : 'flash-outline'}
            onPress={() => setTorch((value) => !value)}
          />
        </View>
      </View>
    </View>
  );
}

function ProductForm({
  actionLabel,
  actionRef,
  categories,
  initial,
  onBusyChange,
  onSubmit,
  showAction = true,
}: {
  actionLabel: string;
  actionRef?: MutableRefObject<(() => void) | undefined>;
  categories: ProductCategory[];
  initial?: Partial<Product>;
  onBusyChange?: (busy: boolean) => void;
  onSubmit: (payload: {
    category?: string;
    name: string;
    priceVariants?: PriceVariant[];
    sellingPrice: number;
  }) => Promise<void>;
  showAction?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [price, setPrice] = useState(initial?.selling_price === undefined ? '' : formatMoneyInput(initial.selling_price));
  const [category, setCategory] = useState(initial?.category ?? '');
  const [variantDrafts, setVariantDrafts] = useState<Array<{ label: string; price: string }>>([]);
  const variantInputRefs = useRef<Array<TextInput | null>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  async function save() {
    if (busy) {
      return;
    }

    const sellingPrice = parseMoneyInput(price);
    const priceVariants = variantDrafts
      .filter((variant) => variant.label.trim() || variant.price)
      .map((variant) => ({
        label: variant.label.trim(),
        sellingPrice: parseMoneyInput(variant.price),
      }));
    if (!name.trim() || !Number.isFinite(sellingPrice) || !category.trim()) {
      Alert.alert('Thiếu dữ liệu', 'Nhập tên sản phẩm, giá bán hợp lệ và chọn danh mục.');
      return;
    }
    if (priceVariants.some((variant) => !variant.label || !Number.isFinite(variant.sellingPrice))) {
      Alert.alert('Thiếu giá theo quy cách', 'Mỗi dòng cần có quy cách và giá hợp lệ.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        category: category.trim(),
        name: name.trim(),
        priceVariants,
        sellingPrice,
      });
    } finally {
      setBusy(false);
    }
  }

  if (actionRef) {
    actionRef.current = save;
  }

  function addVariantDraft() {
    if (!variantDraftsComplete(variantDrafts)) {
      Alert.alert('Thiếu giá theo quy cách', 'Nhập đủ quy cách và giá của các dòng hiện tại trước khi thêm dòng mới.');
      return;
    }

    const nextIndex = variantDrafts.length;
    setVariantDrafts((current) => [...current, { label: '', price: '' }]);
    setTimeout(() => variantInputRefs.current[nextIndex]?.focus(), 80);
  }

  return (
    <View style={styles.form}>
      <View style={styles.formBlock}>
        <Field focusScrollY={120} label="Tên sản phẩm" onChangeText={setName} placeholder="Ví dụ: Sữa tươi ít đường" required value={name} />
        <MoneyField focusScrollY={190} label="Giá bán" onChangeText={setPrice} required value={price} />
        <CategorySelect categories={categories} focusScrollY={250} onChange={setCategory} required value={category} />
      </View>
      <View style={styles.formBlock}>
        <View style={styles.variantHeader}>
          <View style={styles.variantHeaderText}>
            <Text style={styles.fieldLabel}>Giá theo quy cách</Text>
          </View>
          {variantDrafts.length < 8 ? (
            <Button
              compact
              icon="add"
              label="Thêm"
              onPress={addVariantDraft}
              tone="quiet"
            />
          ) : null}
        </View>
        {variantDrafts.length ? (
          <View style={styles.variantTable}>
            <View style={styles.variantTableHeader}>
              <Text style={[styles.variantTableHeading, styles.variantRuleColumn]}>Quy cách</Text>
              <Text style={[styles.variantTableHeading, styles.variantPriceColumn]}>Giá</Text>
              <View style={styles.variantRemoveSlot} />
            </View>
            {variantDrafts.map((variant, index) => (
              <VariantDraftRow
                focusBase={360}
                index={index}
                inputRef={(input) => {
                  variantInputRefs.current[index] = input;
                }}
                key={`variant-${index}`}
                onLabel={(label) => setVariantDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, label } : item))}
                onPrice={(nextPrice) => setVariantDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, price: formatMoneyInput(nextPrice) } : item))}
                onRemove={() => setVariantDrafts((current) => current.filter((_item, itemIndex) => itemIndex !== index))}
                variant={variant}
              />
            ))}
          </View>
        ) : null}
      </View>
      {showAction ? (
        <View style={styles.primaryAction}>
          <Button disabled={busy} icon="save-outline" label={actionLabel} onPress={save} />
        </View>
      ) : null}
    </View>
  );
}

function ProductList({
  categories,
  category,
  loading,
  page,
  pageCount,
  products,
  productCount,
  query,
  role,
  onCategories,
  onCategory,
  onPage,
  onPrice,
  onQuery,
}: {
  categories: ProductCategory[];
  category?: string;
  loading: boolean;
  onCategories: () => void;
  onCategory: (category?: string) => void;
  onPage: (page: number) => void;
  onPrice: (product: Product) => void;
  onQuery: (query: string) => void;
  page: number;
  pageCount: number;
  products: Product[];
  productCount: number;
  query: string;
  role: ShopRole;
}) {
  return (
    <View style={[styles.page, styles.productListPage]}>
      <View style={styles.searchBlock}>
        <View style={styles.searchInputShell}>
          <Ionicons color={palette.inkSoft} name="search" size={18} />
          <TextInput
            autoCorrect={false}
            onChangeText={onQuery}
            placeholder="Tìm sản phẩm"
            placeholderTextColor="#738191"
            style={styles.searchInput}
            value={query}
          />
        </View>
        <Text style={styles.searchMeta}>{productCount} sản phẩm hiện có</Text>
      </View>
      <View style={styles.categoryFilterHeader}>
        <Text style={styles.fieldLabel}>Danh mục</Text>
        {role === 'owner' ? <Button compact icon="settings-outline" label="Quản lý" onPress={onCategories} tone="quiet" /> : null}
      </View>
      <ScrollView
        horizontal
        contentContainerStyle={styles.categoryFilterList}
        showsHorizontalScrollIndicator={false}
        style={styles.categoryFilterScroller}
      >
        <Pressable
          onPress={() => onCategory(undefined)}
          style={({ pressed }) => [styles.categoryChip, !category && styles.categoryChipSelected, pressed && styles.pressed]}
        >
          <Text style={[styles.categoryChipText, !category && styles.categoryChipTextSelected]}>Tất cả</Text>
        </Pressable>
        {categories.map((item) => {
          const selected = category === item.name;
          return (
            <Pressable
              key={item.id}
              onPress={() => onCategory(item.name)}
              style={({ pressed }) => [styles.categoryChip, selected && styles.categoryChipSelected, pressed && styles.pressed]}
            >
              <Text style={[styles.categoryChipText, selected && styles.categoryChipTextSelected]}>{item.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <FlatList
        contentContainerStyle={styles.listContent}
        data={products}
        initialNumToRender={8}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.id}
        ListEmptyComponent={loading ? (
          <View style={styles.listLoading}>
            <ActivityIndicator color={palette.primary} />
            <Text style={styles.muted}>Đang tải sản phẩm...</Text>
          </View>
        ) : <Text style={styles.emptyState}>Chưa có sản phẩm phù hợp.</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => onPrice(item)} style={styles.row}>
            {item.main_image_url ? <Image source={{ uri: item.main_image_url }} style={styles.thumb} /> : <View style={styles.thumbBlank} />}
            <View style={styles.rowText}>
              <Text numberOfLines={2} style={styles.rowTitle}>{item.name}</Text>
              <Text style={styles.priceSmall}>{formatPrice(item.selling_price)}</Text>
              {item.priceVariants?.length ? (
                <View style={styles.listVariantPrices}>
                  {item.priceVariants.map((variant) => (
                    <Text key={variant.id ?? `${item.id}-${variant.label}`} style={styles.listVariantPrice}>
                      {variant.label}: {formatPrice(variant.sellingPrice)}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
            <View style={styles.rowLabels}>
              {!item.is_active ? <Text style={styles.inactivePill}>Ngừng kinh doanh</Text> : null}
              <Text style={styles.rolePill}>{role === 'owner' ? 'Sửa' : 'Xem'}</Text>
            </View>
          </Pressable>
        )}
        maxToRenderPerBatch={8}
        removeClippedSubviews={Platform.OS !== 'web'}
        style={styles.productList}
        updateCellsBatchingPeriod={80}
        windowSize={5}
      />
      {pageCount > 1 ? (
        <View style={styles.pagination}>
          <IconButton accessibilityLabel="Trang trước" disabled={loading || page <= 0} icon="chevron-back" onPress={() => onPage(page - 1)} />
          <Text style={styles.paginationText}>Trang {page + 1}/{pageCount}</Text>
          <IconButton accessibilityLabel="Trang sau" disabled={loading || page >= pageCount - 1} icon="chevron-forward" onPress={() => onPage(page + 1)} />
        </View>
      ) : null}
    </View>
  );
}

function CategoriesScreen({
  categories,
  loading,
  role,
  onCreate,
  onDelete,
  onRename,
}: {
  categories: ProductCategory[];
  loading: boolean;
  onCreate: (name: string) => Promise<void>;
  onDelete: (category: ProductCategory) => Promise<void>;
  onRename: (category: ProductCategory, name: string) => Promise<void>;
  role: ShopRole;
}) {
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string>();
  const [editingName, setEditingName] = useState('');
  const [busy, setBusy] = useState(false);

  async function createCategory() {
    if (!name.trim()) {
      Alert.alert('Thiếu tên danh mục');
      return;
    }

    setBusy(true);
    try {
      await onCreate(name.trim());
      setName('');
    } finally {
      setBusy(false);
    }
  }

  async function renameCategory(category: ProductCategory) {
    if (!editingName.trim()) {
      Alert.alert('Thiếu tên danh mục');
      return;
    }

    setBusy(true);
    try {
      await onRename(category, editingName.trim());
      setEditingId(undefined);
      setEditingName('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardSafeScrollView>
      <ScreenLead
        eyebrow="Master data"
        subtitle="Danh mục dùng để chọn khi tạo sản phẩm và lọc nhanh ở màn tìm kiếm."
        title="Danh mục sản phẩm"
      />
      {role === 'owner' ? (
        <View style={styles.formBlock}>
          <Field label="Danh mục mới" onChangeText={setName} placeholder="Ví dụ: Hàng đông lạnh" value={name} />
          <Button disabled={busy} icon="add" label="Thêm danh mục" onPress={createCategory} />
        </View>
      ) : null}
      {loading ? <ActivityIndicator color={palette.primary} /> : null}
      {categories.map((category) => {
        const editing = editingId === category.id;
        return (
          <View key={category.id} style={styles.categoryAdminRow}>
            {editing ? (
              <TextInput
                autoFocus
                onChangeText={setEditingName}
                placeholder="Tên danh mục"
                placeholderTextColor="#738191"
                style={[styles.input, styles.categoryAdminInput]}
                value={editingName}
              />
            ) : <Text style={styles.categoryAdminName}>{category.name}</Text>}
            {role === 'owner' ? (
              <View style={styles.categoryAdminActions}>
                {editing ? (
                  <>
                    <IconButton accessibilityLabel="Lưu danh mục" disabled={busy} icon="checkmark" onPress={() => renameCategory(category)} />
                    <IconButton
                      accessibilityLabel="Hủy sửa danh mục"
                      disabled={busy}
                      icon="close"
                      onPress={() => {
                        setEditingId(undefined);
                        setEditingName('');
                      }}
                    />
                  </>
                ) : (
                  <>
                    <IconButton
                      accessibilityLabel="Sửa danh mục"
                      disabled={busy}
                      icon="create-outline"
                      onPress={() => {
                        setEditingId(category.id);
                        setEditingName(category.name);
                      }}
                    />
                    <IconButton accessibilityLabel="Xóa danh mục" disabled={busy} icon="trash-outline" onPress={() => onDelete(category)} />
                  </>
                )}
              </View>
            ) : null}
          </View>
        );
      })}
      {!loading && !categories.length ? <Text style={styles.emptyState}>Chưa có danh mục.</Text> : null}
    </KeyboardSafeScrollView>
  );
}

function ScanResults({
  canCreate,
  scan,
  scanPreviewUri,
  onCreate,
  onExisting,
  onPick,
}: {
  canCreate: boolean;
  onCreate: () => void;
  onExisting: () => void;
  onPick: (candidate: ScanCandidate) => void;
  scan: ScanResponse;
  scanPreviewUri?: string;
}) {
  return (
    <KeyboardSafeScrollView>
      <ScreenLead
        eyebrow="Kết quả quét"
        subtitle={scan.matchLevel === 'low'
          ? 'Chưa có kết quả thật gần. Chọn sản phẩm có sẵn hoặc tạo sản phẩm mới từ ảnh.'
          : 'Chọn đúng sản phẩm để xem giá và nhận diện.'}
        title="Gợi ý từ ảnh"
      />
      <View style={styles.scanSummary}>
        {scanPreviewUri ? <Image source={{ uri: scanPreviewUri }} style={styles.scanPreview} /> : null}
        <StatusPill
          label={scan.matchLevel === 'high' ? 'Độ khớp cao' : scan.matchLevel === 'medium' ? 'Cần kiểm tra' : 'Chưa chắc chắn'}
          tone={scan.matchLevel === 'high' ? 'primary' : scan.matchLevel === 'medium' ? 'neutral' : 'accent'}
        />
      </View>
      {scan.results.slice(0, 3).map((item, index) => (
        <Pressable key={item.productId} onPress={() => onPick(item)} style={[styles.row, styles.scanCandidateRow]}>
          {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.scanThumb} /> : <View style={styles.scanThumbBlank} />}
          <View style={styles.scanCandidateText}>
            <Text numberOfLines={1} style={styles.scanCandidateTitle}>{item.name}</Text>
            <Text style={styles.scanCandidatePrice}>{formatPrice(item.price)}</Text>
            {item.priceVariants?.length ? (
              <View style={styles.variantPrices}>
                {item.priceVariants.map((variant) => (
                  <Text key={variant.id ?? `${item.productId}-${variant.label}`} numberOfLines={1} style={styles.variantPrice}>
                    {variant.label}: {formatPrice(variant.sellingPrice)}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
          <Text style={styles.scanMatchRank}>{index === 0 ? 'Gần nhất' : `Gợi ý ${index + 1}`}</Text>
        </Pressable>
      ))}
      <View style={styles.scanResultActions}>
        <View style={styles.inlineAction}>
          <Button compact icon="search-outline" label="Tìm sản phẩm" onPress={onExisting} tone="quiet" />
        </View>
        {canCreate ? (
          <View style={styles.inlineAction}>
            <Button compact icon="add" label="Tạo sản phẩm" onPress={onCreate} tone="quiet" />
          </View>
        ) : null}
      </View>
    </KeyboardSafeScrollView>
  );
}

function PriceScreen({
  categories,
  product,
  role,
  scanId,
  supplementPreviewUri,
  supplementScanId,
  onCaptureSupplement,
  onConfirmed,
  onDelete,
  onIdle,
  onLoading,
  onSuccess,
  onUpdated,
}: {
  categories: ProductCategory[];
  onCaptureSupplement: () => void;
  onConfirmed: () => Promise<void>;
  onDelete: () => Promise<void>;
  onIdle: () => void;
  onLoading: (message: string) => void;
  onSuccess: (message: string) => void;
  onUpdated: () => Promise<void>;
  product: Product;
  role: ShopRole;
  scanId?: string;
  supplementPreviewUri?: string;
  supplementScanId?: string;
}) {
  const [name, setName] = useState(product.name);
  const [category, setCategory] = useState(product.category ?? '');
  const [price, setPrice] = useState(formatMoneyInput(product.selling_price));
  const [busy, setBusy] = useState(false);
  const [references, setReferences] = useState<ProductReference[]>([]);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [priceVariants, setPriceVariants] = useState<PriceVariant[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<Array<{ id?: string; label: string; price: string }>>([]);
  const variantInputRefs = useRef<Array<TextInput | null>>([]);
  const [history, setHistory] = useState<Array<{
    changed_at: string;
    id: string;
    new_price: number;
    old_price: number | null;
  }>>([]);

  useEffect(() => {
    setName(product.name);
    setCategory(product.category ?? '');
    setPrice(formatMoneyInput(product.selling_price));
  }, [product.category, product.id, product.name, product.selling_price]);

  useEffect(() => {
    let active = true;

    setReferencesLoading(true);
    getProductReferences(product.id)
      .then(({ references: nextReferences }) => {
        if (active) {
          setReferences(nextReferences);
        }
      })
      .catch(() => {
        if (active) {
          setReferences([]);
        }
      })
      .finally(() => {
        if (active) {
          setReferencesLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [product.id]);

  async function loadPriceVariants() {
    const { data, error } = await supabase
      .from('product_price_variants')
      .select('id, label, selling_price')
      .eq('product_id', product.id)
      .order('created_at', { ascending: true });

    if (!error) {
      const nextVariants = (data ?? []).map((variant) => ({
        id: variant.id,
        label: variant.label,
        sellingPrice: Number(variant.selling_price),
      }));
      setPriceVariants(nextVariants);
      setVariantDrafts(nextVariants.map((variant) => ({
        id: variant.id,
        label: variant.label,
        price: formatMoneyInput(variant.sellingPrice),
      })));
    }
  }

  useEffect(() => {
    setPriceVariants([]);
    setVariantDrafts([]);
    loadPriceVariants();
  }, [product.id]);

  useEffect(() => {
    supabase
      .from('price_history')
      .select('id, old_price, new_price, changed_at')
      .eq('product_id', product.id)
      .order('changed_at', { ascending: false })
      .limit(10)
      .then(({ data, error }) => {
        if (!error) {
          setHistory((data ?? []) as typeof history);
        }
      });
  }, [product.id]);

  async function confirm() {
    if (!scanId) {
      return;
    }

    setBusy(true);
    onLoading('Đang lưu ảnh nhận diện...');
    try {
      await confirmScan(scanId, product.id);
      onSuccess('Đã lưu ảnh quét vào dữ liệu sản phẩm.');
      await onConfirmed();
    } catch (error) {
      onIdle();
      Alert.alert('Không xác nhận được', (error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProduct() {
    const sellingPrice = parseMoneyInput(price);
    const nextVariants = variantDrafts
      .filter((variant) => variant.label.trim() || variant.price)
      .map((variant) => ({
        label: variant.label.trim(),
        sellingPrice: parseMoneyInput(variant.price),
      }));
    if (!name.trim() || !Number.isFinite(sellingPrice) || !category.trim()) {
      Alert.alert('Thiếu dữ liệu', 'Nhập tên sản phẩm, giá bán hợp lệ và chọn danh mục.');
      return;
    }
    if (nextVariants.some((variant) => !variant.label || !Number.isFinite(variant.sellingPrice))) {
      Alert.alert('Thiếu giá theo quy cách', 'Mỗi dòng cần có quy cách và giá hợp lệ.');
      return;
    }

    setBusy(true);
    onLoading('Đang lưu thay đổi sản phẩm...');
    try {
      await updateProduct(product.id, {
        category: category.trim(),
        name: name.trim(),
        priceVariants: nextVariants,
        scanId: supplementScanId,
        sellingPrice,
      });
      onSuccess('Đã cập nhật sản phẩm.');
      await onUpdated();
    } catch (error) {
      onIdle();
      Alert.alert('Không lưu được sản phẩm', (error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleProductStatus() {
    setBusy(true);
    onLoading('Đang cập nhật trạng thái sản phẩm...');
    const { error } = await supabase
      .from('products')
      .update({ is_active: !product.is_active })
      .eq('id', product.id)
      .eq('shop_id', product.shop_id);
    setBusy(false);

    if (error) {
      onIdle();
      Alert.alert('Không đổi được trạng thái sản phẩm', error.message);
      return;
    }

    onSuccess(product.is_active ? 'Sản phẩm đã chuyển sang ngừng kinh doanh.' : 'Sản phẩm đã kinh doanh lại.');
    await onUpdated();
  }

  function addVariantDraft() {
    if (!variantDraftsComplete(variantDrafts)) {
      Alert.alert('Thiếu giá theo quy cách', 'Nhập đủ quy cách và giá của các dòng hiện tại trước khi thêm dòng mới.');
      return;
    }

    const nextIndex = variantDrafts.length;
    setVariantDrafts((current) => [...current, { label: '', price: '' }]);
    setTimeout(() => variantInputRefs.current[nextIndex]?.focus(), 80);
  }

  return (
    <KeyboardSafeScrollView
      footer={role === 'owner' ? (
        <View style={styles.footer}>
          <View style={styles.footerButtonWide}>
            <Button disabled={busy} icon="save-outline" label="Lưu sản phẩm" onPress={saveProduct} />
          </View>
        </View>
      ) : undefined}
    >
      <View style={styles.productDetailSummary}>
        <View style={styles.productDetailSummaryMain}>
          <Text numberOfLines={2} style={styles.productDetailTitle}>{product.name}</Text>
          {!product.is_active ? <StatusPill label="Ngừng kinh doanh" tone="accent" /> : null}
        </View>
        <View style={styles.productDetailPriceBlock}>
          <Text style={styles.productDetailPriceLabel}>Giá hiện tại</Text>
          <Text adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={styles.productDetailPrice}>
            {formatPrice(product.selling_price)}
          </Text>
        </View>
      </View>
      <View style={styles.referenceSection}>
        <View style={styles.referenceHeading}>
          <RequiredLabel label="Ảnh nhận diện" required variant="section" />
          <Text style={styles.muted}>Tối đa 2 ảnh</Text>
        </View>
        {referencesLoading ? <ActivityIndicator color={palette.primary} /> : null}
        {!referencesLoading && !references.length && role !== 'owner' ? (
          <Text style={styles.muted}>Sản phẩm này chưa có ảnh tham chiếu để nhận diện.</Text>
        ) : null}
        {references.length ? (
          <View style={styles.referenceGrid}>
            {references.map((reference, index) => {
              const imageUri = index === 0 && supplementPreviewUri ? supplementPreviewUri : reference.imageUrl ?? undefined;
              return (
                <Pressable
                  accessibilityLabel={`Chụp lại ảnh nhận diện ${index + 1}`}
                  disabled={role !== 'owner'}
                  key={reference.id}
                  onPress={onCaptureSupplement}
                  style={({ pressed }) => [styles.referenceCard, pressed && role === 'owner' && styles.pressed]}
                >
                  {imageUri ? (
                    <Image source={{ uri: imageUri }} style={styles.referenceImage} />
                  ) : (
                    <View style={styles.referenceImageBlank}>
                      <Ionicons color={palette.inkSoft} name="image-outline" size={24} />
                    </View>
                  )}
                  <Text numberOfLines={1} style={styles.referenceLabel}>
                    {index === 0 && supplementPreviewUri ? 'Ảnh mới' : references.length === 1 ? 'Ảnh tham chiếu' : index === 0 ? 'Ảnh đầu tiên' : 'Confirm mới nhất'}
                  </Text>
                  <Text style={styles.referenceDate}>{new Date(reference.createdAt).toLocaleDateString('vi-VN')}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {!referencesLoading && !references.length && role === 'owner' ? (
          <Pressable
            accessibilityLabel="Chụp ảnh nhận diện sản phẩm"
            onPress={onCaptureSupplement}
            style={({ pressed }) => [styles.supplementPhotoTarget, pressed && styles.pressed]}
          >
            {supplementPreviewUri ? (
              <Image source={{ uri: supplementPreviewUri }} style={styles.supplementPhotoPreview} />
            ) : (
              <View style={styles.supplementPhotoEmpty}>
                <Ionicons color={palette.primaryDark} name="camera-outline" size={34} />
              </View>
            )}
            <View style={styles.supplementCameraBadge}>
              <Ionicons color={palette.white} name="camera" size={16} />
            </View>
          </Pressable>
        ) : null}
      </View>
      {priceVariants.length && role !== 'owner' ? (
        <View style={styles.variantSection}>
          <Text style={styles.sectionTitle}>Giá theo quy cách</Text>
          {priceVariants.map((variant) => (
            <View key={variant.id ?? variant.label} style={styles.variantPriceRow}>
              <Text numberOfLines={1} style={styles.variantLabel}>{variant.label}</Text>
              <Text style={styles.priceSmall}>{formatPrice(variant.sellingPrice)}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {scanId ? (
        <View style={styles.primaryAction}>
          <Button disabled={busy} icon="checkmark-circle-outline" label="Xác nhận đúng sản phẩm" onPress={confirm} />
        </View>
      ) : null}
      {role === 'owner' ? (
        <>
          <View style={styles.priceEditor}>
            <Field focusScrollY={220} label="Tên sản phẩm" onChangeText={setName} required value={name} />
            <CategorySelect categories={categories} focusScrollY={350} onChange={setCategory} required value={category} />
            <MoneyField focusScrollY={290} label="Giá bán" onChangeText={setPrice} required value={price} />
          </View>
          <View style={styles.variantSection}>
            <View style={styles.variantHeader}>
              <View style={styles.variantHeaderText}>
                <Text style={styles.sectionTitle}>Giá theo quy cách</Text>
              </View>
              {variantDrafts.length < 8 ? (
                <Button
                  compact
                  icon="add"
                  label="Thêm"
                  onPress={addVariantDraft}
                  tone="quiet"
                />
              ) : null}
            </View>
            {variantDrafts.length ? (
              <View style={styles.variantTable}>
                <View style={styles.variantTableHeader}>
                  <Text style={[styles.variantTableHeading, styles.variantRuleColumn]}>Quy cách</Text>
                  <Text style={[styles.variantTableHeading, styles.variantPriceColumn]}>Giá</Text>
                  <View style={styles.variantRemoveSlot} />
                </View>
                {variantDrafts.map((variant, index) => (
                  <VariantDraftRow
                    focusBase={480}
                    index={index}
                    inputRef={(input) => {
                      variantInputRefs.current[index] = input;
                    }}
                    key={variant.id ?? `detail-variant-${index}`}
                    onLabel={(label) => setVariantDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, label } : item))}
                    onPrice={(nextPrice) => setVariantDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, price: formatMoneyInput(nextPrice) } : item))}
                    onRemove={() => setVariantDrafts((current) => current.filter((_item, itemIndex) => itemIndex !== index))}
                    variant={variant}
                  />
                ))}
              </View>
            ) : <Text style={styles.fieldHelper}>Chưa có giá theo quy cách.</Text>}
          </View>
          <View style={styles.productStatusAction}>
            <Button
              disabled={busy}
              icon={product.is_active ? 'ban-outline' : 'refresh-outline'}
              label={product.is_active ? 'Ngừng kinh doanh' : 'Kinh doanh lại'}
              onPress={toggleProductStatus}
              tone={product.is_active ? 'danger' : 'quiet'}
            />
          </View>
          <View style={styles.productStatusAction}>
            <Button disabled={busy} icon="trash-outline" label="Xóa sản phẩm" onPress={onDelete} tone="danger" />
          </View>
        </>
      ) : (
        <Text style={styles.muted}>Nhân viên chỉ xem giá. Chủ tiệm có thể sửa giá.</Text>
      )}
      <Text style={styles.sectionTitle}>Lịch sử giá</Text>
      {history.length ? history.map((item) => (
        <View key={item.id} style={styles.historyRow}>
          <Text style={styles.historyPrice}>
            {item.old_price === null ? 'Giá ban đầu' : formatPrice(item.old_price)} → {formatPrice(item.new_price)}
          </Text>
          <Text style={styles.muted}>{new Date(item.changed_at).toLocaleString('vi-VN')}</Text>
        </View>
      )) : <Text style={styles.muted}>Chưa có lần đổi giá nào.</Text>}
    </KeyboardSafeScrollView>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  const [session, setSession] = useState<Session | null>(null);
  const scannedProductSaveRef = useRef<(() => void) | undefined>(undefined);
  const [scannedProductFormBusy, setScannedProductFormBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopId] = useState<string>();
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [view, setView] = useState<ViewName>('home');
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productCount, setProductCount] = useState(0);
  const [productPage, setProductPage] = useState(0);
  const [query, setQuery] = useState('');
  const [categoryQuery, setCategoryQuery] = useState<string>();
  const [scan, setScan] = useState<ScanResponse>();
  const [scanPreviewUri, setScanPreviewUri] = useState<string>();
  const [createReferenceScans, setCreateReferenceScans] = useState<CreateReferenceScan[]>([]);
  const [createReferenceReplaceIndex, setCreateReferenceReplaceIndex] = useState<number>();
  const [selectedProduct, setSelectedProduct] = useState<Product>();
  const [selectedScanId, setSelectedScanId] = useState<string>();
  const [supplementScanId, setSupplementScanId] = useState<string>();
  const [supplementPreviewUri, setSupplementPreviewUri] = useState<string>();
  const [cameraPurpose, setCameraPurpose] = useState<CameraPurpose>('lookup');
  const [profileOpen, setProfileOpen] = useState(false);
  const [operation, setOperation] = useState<{ message: string; phase: 'loading' | 'success' }>();
  const [viewHistory, setViewHistory] = useState<ViewName[]>([]);

  const activeShop = useMemo(() => shops.find((shop) => shop.id === activeShopId), [activeShopId, shops]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      loadShops();
    } else {
      setShops([]);
      setActiveShopId(undefined);
      setCategories([]);
    }
  }, [session]);

  useEffect(() => {
    if (activeShopId) {
      loadProducts();
    }
  }, [activeShopId, categoryQuery, productPage, query]);

  useEffect(() => {
    if (activeShopId) {
      loadCategories();
    }
  }, [activeShopId]);

  useEffect(() => {
    if (operation?.phase !== 'success') {
      return;
    }

    const timeout = setTimeout(() => setOperation(undefined), 1300);
    return () => clearTimeout(timeout);
  }, [operation]);

  function showLoading(message: string) {
    setOperation({ message, phase: 'loading' });
  }

  function showSuccess(message: string) {
    setOperation({ message, phase: 'success' });
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (profileOpen) {
        setProfileOpen(false);
        return true;
      }

      if (view === 'home') {
        return false;
      }

      goBack();
      return true;
    });

    return () => subscription.remove();
  }, [profileOpen, view, viewHistory]);

  async function loadShops() {
    const { data, error } = await supabase.from('shop_members').select('role, shops(id, name)').order('created_at');
    if (error) {
      Alert.alert('Không tải được cửa hàng', error.message);
      return;
    }

    const next = (data ?? [])
      .map((membership) => {
        const shop = Array.isArray(membership.shops) ? membership.shops[0] : membership.shops;
        return shop ? { id: shop.id, name: shop.name, role: membership.role as ShopRole } : null;
      })
      .filter(Boolean) as Shop[];
    setShops(next);
    setActiveShopId((current) => current ?? next[0]?.id);
  }

  async function loadProducts() {
    setProductsLoading(true);
    let request = supabase
      .from('products')
      .select('id, shop_id, name, category, brand, selling_price, note, main_image_url, is_active', { count: 'exact' })
      .eq('shop_id', activeShopId)
      .order('name')
      .range(productPage * productPageSize, productPage * productPageSize + productPageSize - 1);

    if (query.trim()) {
      request = request.ilike('name', `%${query.trim()}%`);
    }
    if (categoryQuery) {
      request = request.eq('category', categoryQuery);
    }

    try {
      const { count, data, error } = await request;
      if (error) {
        Alert.alert('Không tải được sản phẩm', error.message);
        return;
      }
      const nextProducts = (data ?? []) as Product[];
      const productIds = nextProducts.map((product) => product.id);
      let variantsByProduct = new Map<string, PriceVariant[]>();
      if (productIds.length) {
        const { data: variants, error: variantError } = await supabase
          .from('product_price_variants')
          .select('id, product_id, label, selling_price')
          .in('product_id', productIds)
          .order('created_at', { ascending: true });
        if (variantError) {
          console.warn('Could not load product price variants for product list.', variantError.message);
        } else {
          variantsByProduct = (variants ?? []).reduce((next, variant) => {
            const productVariants = next.get(variant.product_id) ?? [];
            productVariants.push({
              id: variant.id,
              label: variant.label,
              sellingPrice: Number(variant.selling_price),
            });
            next.set(variant.product_id, productVariants);
            return next;
          }, new Map<string, PriceVariant[]>());
        }
      }

      setProductCount(count ?? 0);
      setProducts(nextProducts.map((product) => ({
        ...product,
        priceVariants: variantsByProduct.get(product.id) ?? [],
      })));
    } finally {
      setProductsLoading(false);
    }
  }

  async function loadCategories() {
    const { data, error } = await supabase
      .from('product_categories')
      .select('id, name')
      .eq('shop_id', activeShopId)
      .order('display_order')
      .order('name');

    if (error) {
      Alert.alert('Không tải được danh mục', error.message);
      return;
    }

    setCategories((data ?? []) as ProductCategory[]);
  }

  async function createCategory(name: string) {
    showLoading('Đang thêm danh mục...');
    const { error } = await supabase.from('product_categories').insert({
      display_order: (categories.length + 1) * 10,
      name,
      shop_id: activeShopId,
    });
    if (error) {
      setOperation(undefined);
      Alert.alert('Không tạo được danh mục', error.message);
      return;
    }

    showSuccess('Đã thêm danh mục.');
    await loadCategories();
  }

  async function renameCategory(category: ProductCategory, name: string) {
    showLoading('Đang cập nhật danh mục...');
    const { error } = await supabase
      .from('product_categories')
      .update({ name })
      .eq('id', category.id)
      .eq('shop_id', activeShopId);
    if (error) {
      setOperation(undefined);
      Alert.alert('Không sửa được danh mục', error.message);
      return;
    }

    const { error: productError } = await supabase
      .from('products')
      .update({ category: name })
      .eq('shop_id', activeShopId)
      .eq('category', category.name);
    if (productError) {
      setOperation(undefined);
      Alert.alert('Đã đổi tên danh mục nhưng chưa cập nhật sản phẩm', productError.message);
      return;
    }

    setCategoryQuery((current) => current === category.name ? name : current);
    showSuccess('Đã cập nhật danh mục.');
    await Promise.all([loadCategories(), loadProducts()]);
  }

  async function deleteCategory(category: ProductCategory) {
    Alert.alert('Xóa danh mục?', 'Sản phẩm đã gắn danh mục này vẫn còn và vẫn tìm được ở mục Tất cả.', [
      { text: 'Hủy', style: 'cancel' },
      {
        style: 'destructive',
        text: 'Xóa',
        onPress: async () => {
          showLoading('Đang xóa danh mục...');
          const { error } = await supabase
            .from('product_categories')
            .delete()
            .eq('id', category.id)
            .eq('shop_id', activeShopId);
          if (error) {
            setOperation(undefined);
            Alert.alert('Không xóa được danh mục', error.message);
            return;
          }

          setCategoryQuery((current) => current === category.name ? undefined : current);
          showSuccess('Đã xóa danh mục.');
          await loadCategories();
        },
      },
    ]);
  }

  function addCreateReferenceScan(scanId: string, previewUri?: string, replaceIndex?: number) {
    setCreateReferenceScans((current) => {
      if (replaceIndex !== undefined) {
        const targetIndex = Math.min(Math.max(replaceIndex, 0), 1);
        const next = [...current];
        next[targetIndex] = { previewUri, scanId };
        return next.filter(Boolean).slice(0, 2);
      }

      const existingIndex = current.findIndex((item) => item.scanId === scanId);
      if (existingIndex >= 0) {
        return current.map((item, index) => index === existingIndex ? { previewUri: previewUri ?? item.previewUri, scanId } : item);
      }

      const next = [...current, { previewUri, scanId }];
      return next.slice(-2);
    });
  }

  async function submitScan(uri: string) {
    if (!activeShopId) {
      return;
    }

    try {
      const returnsToCreate = cameraPurpose === 'product-create';
      const returnsToSupplement = cameraPurpose === 'product-supplement';
      const createReplaceIndex = createReferenceReplaceIndex;
      const response = await scanProduct(activeShopId, uri, returnsToCreate || returnsToSupplement ? 'reference' : 'lookup');
      setScan(response);
      getScanPreviewUri(response.scanId)
        .then((previewUri) => {
          if (returnsToSupplement) {
            setSupplementPreviewUri(previewUri);
          } else if (returnsToCreate) {
            setScanPreviewUri(previewUri);
            addCreateReferenceScan(response.scanId, previewUri, createReplaceIndex);
          } else {
            setScanPreviewUri(previewUri);
          }
        })
        .catch(() => {
          if (returnsToSupplement) {
            setSupplementPreviewUri(undefined);
          } else {
            if (returnsToCreate) {
              addCreateReferenceScan(response.scanId, undefined, createReplaceIndex);
            }
            setScanPreviewUri(undefined);
          }
        });
      if (returnsToCreate) {
        addCreateReferenceScan(response.scanId, undefined, createReplaceIndex);
        setCreateReferenceReplaceIndex(undefined);
      }
      setCameraPurpose('lookup');
      if (returnsToSupplement) {
        setSupplementScanId(response.scanId);
        goBack();
      } else if (returnsToCreate) {
        goBack();
      } else {
        navigate('scan-results');
      }
    } catch (error) {
      Alert.alert('Không quét được ảnh', (error as Error).message);
    }
  }

  function openLookupCamera() {
    setCameraPurpose('lookup');
    navigate('camera');
  }

  function openCreatePhotoCamera(replaceIndex?: number) {
    setCreateReferenceReplaceIndex(replaceIndex);
    setCameraPurpose('product-create');
    navigate('camera');
  }

  function openSupplementPhotoCamera() {
    setCameraPurpose('product-supplement');
    navigate('camera');
  }

  function navigate(nextView: ViewName) {
    if (nextView === view) {
      return;
    }

    setProfileOpen(false);
    setViewHistory((history) => [...history, view]);
    setView(nextView);
  }

  function replaceView(nextView: ViewName) {
    setProfileOpen(false);
    setViewHistory((history) => history[history.length - 1] === nextView ? history.slice(0, -1) : history);
    setView(nextView);
  }

  function goBack() {
    setProfileOpen(false);
    const previousView = viewHistory[viewHistory.length - 1];
    if (!previousView) {
      goHome();
      return;
    }

    setViewHistory((history) => history.slice(0, -1));
    setView(previousView);
  }

  function goHome() {
    setScan(undefined);
    setScanPreviewUri(undefined);
    setCreateReferenceScans([]);
    setCreateReferenceReplaceIndex(undefined);
    setSelectedProduct(undefined);
    setSelectedScanId(undefined);
    setSupplementScanId(undefined);
    setSupplementPreviewUri(undefined);
    setCameraPurpose('lookup');
    setProfileOpen(false);
    setViewHistory([]);
    setView('home');
  }

  function showCandidate(candidate: ScanCandidate) {
    if (!activeShopId) {
      return;
    }

    setSelectedProduct({
      brand: null,
      category: null,
      id: candidate.productId,
      is_active: true,
      main_image_url: candidate.imageUrl,
      name: candidate.name,
      note: null,
      selling_price: candidate.price,
      shop_id: activeShopId,
    });
    setSupplementScanId(undefined);
    setSupplementPreviewUri(undefined);
    setSelectedScanId(scan?.scanId);
    navigate('price');
  }

  function promoteConfirmedCandidate(productId: string) {
    setScan((current) => {
      if (!current) {
        return current;
      }

      const confirmed = current.results.find((candidate) => candidate.productId === productId);
      if (!confirmed) {
        return current;
      }

      return {
        ...current,
        results: [confirmed, ...current.results.filter((candidate) => candidate.productId !== productId)],
      };
    });
  }

  async function createManualProduct(_payload: {
    category?: string;
    name: string;
    priceVariants?: PriceVariant[];
    sellingPrice: number;
  }) {
    Alert.alert('Cần ảnh nhận diện', 'Chụp ít nhất 1 ảnh nhận diện sản phẩm trước khi lưu.');
    return;
  }

  async function createScannedProduct(payload: {
    category?: string;
    name: string;
    priceVariants?: PriceVariant[];
    sellingPrice: number;
  }) {
    if (!scan) {
      return;
    }
    const referenceScanIds = createReferenceScans.map((reference) => reference.scanId);
    if (referenceScanIds.length < 1) {
      Alert.alert('Cần thêm ảnh nhận diện', 'Chụp ít nhất 1 ảnh sản phẩm trước khi lưu.');
      return;
    }
    showLoading('Đang lưu sản phẩm và ảnh...');
    try {
      const created = await createProductFromScan(referenceScanIds[0], { ...payload, referenceScanIds });
      const createdCandidate: ScanCandidate = {
        imageUrl: createReferenceScans[0]?.previewUri ?? scanPreviewUri ?? null,
        name: payload.name,
        price: payload.sellingPrice,
        priceVariants: payload.priceVariants ?? [],
        productId: created.productId,
        similarity: 1,
      };
      setScan((current) => {
        if (!current || current.scanId !== scan.scanId) {
          return current;
        }

        return {
          ...current,
          matchLevel: 'high',
          results: [createdCandidate, ...current.results.filter((candidate) => candidate.productId !== created.productId)],
        };
      });
      await loadProducts();
      setCreateReferenceScans([]);
      setCreateReferenceReplaceIndex(undefined);
      showSuccess(referenceScanIds.length > 1 ? 'Đã lưu sản phẩm mới và 2 ảnh nhận diện.' : 'Đã lưu sản phẩm mới và ảnh nhận diện.');
      goBack();
    } catch (error) {
      setOperation(undefined);
      Alert.alert('Không tạo được sản phẩm', (error as Error).message);
    }
  }

  async function removeSelectedProduct() {
    if (!selectedProduct) {
      return;
    }

    Alert.alert('Xóa sản phẩm?', 'Ảnh, embedding, lịch sử giá và giá theo quy cách của sản phẩm sẽ bị xóa.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: async () => {
          showLoading('Đang xóa sản phẩm và dữ liệu liên quan...');
          try {
            await deleteProduct(selectedProduct.id);
            await loadProducts();
            setSelectedProduct(undefined);
            setSupplementScanId(undefined);
            setSupplementPreviewUri(undefined);
            showSuccess('Đã xóa sản phẩm.');
            replaceView('products');
          } catch (error) {
            setOperation(undefined);
            Alert.alert('Không xóa được sản phẩm', (error as Error).message);
          }
        },
      },
    ]);
  }

  if ((!fontsLoaded && !fontError) || !ready) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.shell}>
          <View style={styles.loadingScreen}>
            <ActivityIndicator color={palette.primary} size="large" />
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  if (!session) {
    return <SafeAreaProvider><SafeAreaView style={styles.shell}><AuthScreen /></SafeAreaView></SafeAreaProvider>;
  }

  if (!shops.length) {
    return <SafeAreaProvider><SafeAreaView style={styles.shell}><ShopSetup onReady={loadShops} /></SafeAreaView></SafeAreaProvider>;
  }

  const role = activeShop?.role ?? 'staff';
  const screenTitle: Record<ViewName, string> = {
    camera: 'Chụp sản phẩm',
    categories: 'Danh mục',
    create: scan ? 'Tạo từ ảnh' : 'Thêm sản phẩm',
    home: 'Trang chính',
    price: 'Chi tiết giá',
    products: 'Sản phẩm',
    'scan-results': 'Kết quả quét',
  };

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.shell}>
        <View style={styles.topbar}>
          <IconButton accessibilityLabel="Về trang chính" icon="home-outline" onPress={goHome} />
          {view !== 'home' ? <IconButton accessibilityLabel="Quay lại" icon="arrow-back" onPress={goBack} /> : null}
          <Text numberOfLines={1} style={styles.topbarTitle}>{screenTitle[view]}</Text>
          <IconButton
            accessibilityLabel="Mở hồ sơ"
            icon={profileOpen ? 'person-circle' : 'person-circle-outline'}
            onPress={() => setProfileOpen((current) => !current)}
          />
        </View>
        {profileOpen ? (
          <>
            <Pressable accessibilityLabel="Đóng hồ sơ" onPress={() => setProfileOpen(false)} style={styles.profileBackdrop} />
            <View style={styles.profileMenu}>
              <Text numberOfLines={1} style={styles.profileTitle}>{session.user.email ?? 'Tài khoản cửa hàng'}</Text>
              <Text style={styles.profileMeta}>{activeShop?.name}</Text>
              <Text style={styles.profileMeta}>{role === 'owner' ? 'Chủ tiệm' : 'Người bán phụ'}</Text>
              <Button icon="log-out-outline" label="Đăng xuất" onPress={() => supabase.auth.signOut()} tone="quiet" />
            </View>
          </>
        ) : null}
        {operation ? <OperationModal message={operation.message} phase={operation.phase} /> : null}
        {view === 'home' ? (
          <View style={styles.page}>
            <View style={styles.homeHero}>
              <StatusPill label={role === 'owner' ? 'Chủ tiệm' : 'Người bán phụ'} tone="neutral" />
              <ScreenLead
                eyebrow="Quầy bán hàng"
                subtitle="Quét để tra giá ngay, hoặc tìm lại sản phẩm đã lưu."
                title="Tra giá nhanh"
              />
            </View>
            <View style={styles.quickActions}>
              {role === 'owner' ? (
                <Button
                  icon="add-circle-outline"
                  label="Thêm sản phẩm thủ công"
                  onPress={() => {
                    setScan(undefined);
                    setScanPreviewUri(undefined);
                    setCreateReferenceScans([]);
                    navigate('create');
                  }}
                  tone="quiet"
                />
              ) : null}
              <Button
                icon="search-outline"
                label="Tìm sản phẩm"
                onPress={() => {
                  setScan(undefined);
                  setSelectedScanId(undefined);
                  setProductPage(0);
                  navigate('products');
                }}
                tone="quiet"
              />
              <Button icon="camera-outline" label="Chụp sản phẩm" onPress={openLookupCamera} />
            </View>
          </View>
        ) : null}
        {view === 'camera' ? (
          <CameraScreen
            mode={cameraPurpose === 'lookup' ? 'lookup' : 'reference'}
            onBack={goBack}
            onScan={submitScan}
          />
        ) : null}
        {view === 'products' ? (
          <ProductList
            categories={categories}
            category={categoryQuery}
            loading={productsLoading}
            onCategories={() => navigate('categories')}
            onCategory={(nextCategory) => {
              setCategoryQuery(nextCategory);
              setProductPage(0);
            }}
            onPage={setProductPage}
            onPrice={(product) => {
              setSelectedProduct(product);
              setSupplementScanId(undefined);
              setSupplementPreviewUri(undefined);
              navigate('price');
            }}
            onQuery={(nextQuery) => {
              setProductPage(0);
              setQuery(nextQuery);
            }}
            page={productPage}
            pageCount={Math.max(1, Math.ceil(productCount / productPageSize))}
            productCount={productCount}
            products={products}
            query={query}
            role={role}
          />
        ) : null}
        {view === 'categories' ? (
          <CategoriesScreen
            categories={categories}
            loading={false}
            onCreate={createCategory}
            onDelete={deleteCategory}
            onRename={renameCategory}
            role={role}
          />
        ) : null}
        {view === 'create' ? (
          <KeyboardSafeScrollView
            footer={(
              <View style={styles.footer}>
                <View style={styles.footerButtonWide}>
                  <Button
                    disabled={scannedProductFormBusy || createReferenceScans.length < 1}
                    icon="save-outline"
                    label="Lưu ảnh và sản phẩm"
                    onPress={() => scannedProductSaveRef.current?.()}
                  />
                </View>
              </View>
            )}
          >
            <ScreenLead
              eyebrow={scan ? 'Ảnh nhận diện' : 'Sản phẩm mới'}
              subtitle="Chụp ít nhất 1 ảnh, đưa sản phẩm gần camera và giữ nhãn rõ."
              title={scan ? 'Tạo sản phẩm mới' : 'Thêm sản phẩm'}
            />
            <View style={styles.referenceSection}>
              <View style={styles.referenceHeading}>
                <RequiredLabel label="Ảnh nhận diện" required variant="section" />
                <Text style={styles.muted}>{createReferenceScans.length}/2 ảnh</Text>
              </View>
              <View style={styles.referenceGrid}>
                {[0, 1].map((index) => {
                  const reference = createReferenceScans[index];
                  return (
                    <Pressable
                      accessibilityLabel={reference ? `Chụp lại ảnh ${index + 1}` : `Chụp ảnh ${index + 1}`}
                      key={`create-reference-${index}`}
                      onPress={() => openCreatePhotoCamera(index)}
                      style={({ pressed }) => [styles.referenceCard, pressed && styles.pressed]}
                    >
                      {reference?.previewUri ? (
                        <Image source={{ uri: reference.previewUri }} style={styles.referenceImage} />
                      ) : (
                        <View style={styles.referenceImageBlank}>
                          <Ionicons color={palette.primaryDark} name={reference ? 'image-outline' : 'camera-outline'} size={24} />
                        </View>
                      )}
                      <Text numberOfLines={1} style={styles.referenceLabel}>{`Ảnh ${index + 1}`}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <ProductForm
              actionRef={scannedProductSaveRef}
              actionLabel="Lưu ảnh và sản phẩm"
              categories={categories}
              onBusyChange={setScannedProductFormBusy}
              onSubmit={scan ? createScannedProduct : createManualProduct}
              showAction={false}
            />
          </KeyboardSafeScrollView>
        ) : null}
        {view === 'scan-results' && scan ? (
          <ScanResults
            canCreate={role === 'owner'}
            onCreate={() => {
              setCreateReferenceReplaceIndex(undefined);
              setCreateReferenceScans(scanPreviewUri ? [{ previewUri: scanPreviewUri, scanId: scan.scanId }] : [{ scanId: scan.scanId }]);
              navigate('create');
            }}
            onExisting={() => {
              setSelectedScanId(scan.scanId);
              setProductPage(0);
              navigate('products');
            }}
            onPick={showCandidate}
            scan={scan}
            scanPreviewUri={scanPreviewUri}
          />
        ) : null}
        {view === 'price' && selectedProduct ? (
          <PriceScreen
            categories={categories}
            onCaptureSupplement={openSupplementPhotoCamera}
            onConfirmed={async () => {
              await loadProducts();
              promoteConfirmedCandidate(selectedProduct.id);
              setSelectedScanId(undefined);
              goBack();
            }}
            onDelete={removeSelectedProduct}
            onIdle={() => setOperation(undefined)}
            onLoading={showLoading}
            onSuccess={showSuccess}
            onUpdated={async () => {
              await loadProducts();
              setSelectedScanId(undefined);
              setSupplementScanId(undefined);
              setSupplementPreviewUri(undefined);
              replaceView('products');
            }}
            product={selectedProduct}
            role={role}
            scanId={selectedScanId}
            supplementPreviewUri={supplementPreviewUri}
            supplementScanId={supplementScanId}
          />
        ) : null}
        {view === 'scan-results' ? (
          <View style={styles.footer}>
            <View style={styles.footerButtonWide}>
              <Button icon="camera-outline" label="Quét sản phẩm khác" onPress={openLookupCamera} />
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  auth: { flex: 1, gap: 24, justifyContent: 'center', paddingBottom: 36, paddingHorizontal: 20, paddingTop: 28 },
  authForm: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, padding: 16 },
  authHeader: { gap: 8 },
  authTitle: { color: palette.inkSoft, fontFamily: font.medium, fontSize: 18, lineHeight: 26, maxWidth: 330 },
  brand: { color: palette.primaryDark, fontFamily: font.extraBold, fontSize: 34, lineHeight: 40 },
  button: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  buttonCompact: { minHeight: 40, paddingHorizontal: 11, paddingVertical: 8 },
  button_danger: { backgroundColor: '#b42318', borderColor: '#b42318' },
  button_primary: { backgroundColor: palette.primary, borderColor: palette.primary },
  button_quiet: { backgroundColor: palette.white, borderColor: palette.border },
  buttonText: { color: palette.white, flexShrink: 1, fontFamily: font.bold, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  camera: { flex: 1 },
  cameraActions: {
    alignItems: 'center',
    backgroundColor: 'rgba(21, 32, 43, 0.36)',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    padding: 10,
  },
  cameraHint: {
    alignSelf: 'center',
    backgroundColor: 'rgba(21, 32, 43, 0.8)',
    borderRadius: 8,
    gap: 3,
    maxWidth: 330,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cameraHintText: { color: '#e6eef3', fontFamily: font.regular, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  cameraHintTitle: { color: palette.white, fontFamily: font.bold, fontSize: 15, lineHeight: 20, textAlign: 'center' },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingBottom: 18, paddingHorizontal: 16, paddingTop: 18 },
  cameraPage: { backgroundColor: palette.ink, flex: 1 },
  capturedPhoto: { backgroundColor: palette.ink, flex: 1, resizeMode: 'contain' },
  categoryAdminActions: { flexDirection: 'row', gap: 7 },
  categoryAdminInput: { flex: 1, minHeight: 44 },
  categoryAdminName: { color: palette.ink, flex: 1, fontFamily: font.bold, fontSize: 15, lineHeight: 21 },
  categoryAdminRow: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    minHeight: 64,
    padding: 10,
  },
  categoryChip: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 11,
  },
  categoryChipSelected: { backgroundColor: palette.primarySoft, borderColor: '#c6ded8' },
  categoryChipText: { color: palette.inkSoft, fontFamily: font.semiBold, fontSize: 13, lineHeight: 18 },
  categoryChipTextSelected: { color: palette.primaryDark },
  categoryFilterHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  categoryFilterList: { alignItems: 'center', gap: 8, paddingBottom: 2 },
  categoryFilterScroller: { flexGrow: 0, maxHeight: 44 },
  categoryList: { gap: 8, paddingTop: 10 },
  categoryRow: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  categoryRowSelected: { backgroundColor: palette.primarySoft, borderColor: '#c6ded8' },
  categoryText: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  categoryTextSelected: { color: palette.primaryDark, fontFamily: font.bold },
  center: { flex: 1, justifyContent: 'center', padding: 20 },
  createPhotoActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  createPhotoBlock: { gap: 10 },
  createPhotoPreview: {
    alignSelf: 'center',
    aspectRatio: 1,
    backgroundColor: palette.canvasStrong,
    borderRadius: 8,
    height: 220,
    maxWidth: 260,
    resizeMode: 'contain',
    width: '100%',
  },
  disabled: { opacity: 0.52 },
  emptyState: {
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    color: palette.inkSoft,
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    padding: 16,
  },
  eyebrow: { color: palette.primaryDark, fontFamily: font.bold, fontSize: 12, lineHeight: 16, textTransform: 'uppercase' },
  field: { gap: 7, marginBottom: 12 },
  fieldHelper: { color: palette.inkSoft, fontFamily: font.regular, fontSize: 12, lineHeight: 18 },
  fieldLabel: { color: '#293946', fontFamily: font.semiBold, fontSize: 13, lineHeight: 18 },
  footer: {
    backgroundColor: palette.white,
    borderTopColor: palette.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 10,
    paddingBottom: 16,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  footerButtonWide: { flex: 1 },
  form: { gap: 12 },
  formActions: { gap: 10, paddingTop: 4 },
  formBlock: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, padding: 14 },
  historyPrice: { color: '#293946', fontFamily: font.bold, fontSize: 14, lineHeight: 20 },
  historyRow: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, gap: 4, padding: 12 },
  homeHero: { gap: 14 },
  homeMetrics: { flexDirection: 'row', gap: 10, paddingTop: 6 },
  iconButton: {
    alignItems: 'center',
    backgroundColor: palette.primarySoft,
    borderColor: '#c6ded8',
    borderRadius: 8,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  inactivePill: {
    backgroundColor: '#fff1ea',
    borderRadius: 8,
    color: '#934018',
    fontFamily: font.bold,
    fontSize: 11,
    lineHeight: 15,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 5,
    textAlign: 'center',
  },
  input: {
    backgroundColor: palette.white,
    borderColor: '#bcc8d0',
    borderRadius: 8,
    borderWidth: 1,
    color: palette.ink,
    fontFamily: font.medium,
    fontSize: 16,
    lineHeight: 22,
    minHeight: 52,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  inputMultiline: { minHeight: 96, paddingTop: 13, textAlignVertical: 'top' },
  keyboardArea: { flex: 1, minHeight: 0 },
  keyboardPage: { paddingBottom: 180 },
  leadText: { color: palette.inkSoft, fontFamily: font.regular, fontSize: 14, lineHeight: 21 },
  listContent: { flexGrow: 1, paddingBottom: 24 },
  listVariantPrice: { color: palette.inkSoft, fontFamily: font.semiBold, fontSize: 11, lineHeight: 15 },
  listVariantPrices: { gap: 2, paddingTop: 1 },
  listLoading: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 10,
    justifyContent: 'center',
    minHeight: 120,
    padding: 16,
  },
  loadingScreen: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  matchRank: { color: palette.primaryDark, fontFamily: font.bold, fontSize: 12, lineHeight: 18, textAlign: 'right' },
  metric: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, flex: 1, gap: 2, padding: 12 },
  metricLabel: { color: palette.inkSoft, fontFamily: font.medium, fontSize: 12, lineHeight: 17 },
  metricValue: { color: palette.ink, fontFamily: font.extraBold, fontSize: 24, lineHeight: 30 },
  moneyInput: { flex: 1, paddingRight: 40 },
  moneyInputShell: { justifyContent: 'center', position: 'relative' },
  moneySuffix: { color: palette.inkSoft, fontFamily: font.bold, fontSize: 16, lineHeight: 22, position: 'absolute', right: 14 },
  moneySuggestion: {
    backgroundColor: palette.primarySoft,
    borderColor: '#c6ded8',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  moneySuggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moneySuggestionText: { color: palette.primaryDark, fontFamily: font.semiBold, fontSize: 12, lineHeight: 16 },
  muted: { color: palette.inkSoft, fontFamily: font.regular, fontSize: 13, lineHeight: 19 },
  operationBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(21, 32, 43, 0.34)',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  operationMessage: { color: palette.inkSoft, fontFamily: font.medium, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  operationModal: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    gap: 8,
    maxWidth: 320,
    minWidth: 250,
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  operationTitle: { color: palette.ink, fontFamily: font.extraBold, fontSize: 18, lineHeight: 23 },
  page: { flexGrow: 1, gap: 14, paddingBottom: 30, paddingHorizontal: 16, paddingTop: 18 },
  pagination: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 4, paddingTop: 4 },
  paginationText: { color: palette.inkSoft, fontFamily: font.semiBold, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.82 },
  priceEditor: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, gap: 2, padding: 14 },
  priceSmall: { color: palette.accent, fontFamily: font.bold, fontSize: 17, lineHeight: 22 },
  primaryAction: { paddingTop: 2 },
  productList: { flex: 1, minHeight: 0 },
  productListPage: { flex: 1, minHeight: 0 },
  productDetailPrice: { color: palette.accent, fontFamily: font.extraBold, fontSize: 21, lineHeight: 26, textAlign: 'right' },
  productDetailPriceBlock: { alignItems: 'flex-end', flexShrink: 0, gap: 1, maxWidth: '45%' },
  productDetailPriceLabel: { color: palette.inkSoft, fontFamily: font.semiBold, fontSize: 11, lineHeight: 15 },
  productDetailSummary: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 74,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  productDetailSummaryMain: { flex: 1, gap: 5, minWidth: 0 },
  productDetailTitle: { color: palette.ink, fontFamily: font.extraBold, fontSize: 18, lineHeight: 23 },
  productHero: { aspectRatio: 1, backgroundColor: palette.canvasStrong, borderRadius: 8, height: 112, resizeMode: 'cover', width: 112 },
  productHeroBlank: { backgroundColor: palette.canvasStrong, borderRadius: 8, height: 112, width: 112 },
  productSummary: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  productStatusAction: { paddingTop: 2 },
  profileBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(21, 32, 43, 0.16)', zIndex: 7 },
  profileMenu: {
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    elevation: 6,
    gap: 6,
    padding: 14,
    position: 'absolute',
    right: 16,
    shadowColor: palette.ink,
    shadowOffset: { height: 5, width: 0 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    top: Platform.OS === 'android' ? 74 : 68,
    width: 280,
    zIndex: 8,
  },
  profileMeta: { color: palette.inkSoft, fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  profileTitle: { color: palette.ink, fontFamily: font.bold, fontSize: 15, lineHeight: 21 },
  progressBlock: { alignItems: 'center', flexDirection: 'row', gap: 10, width: '100%' },
  progressFill: { backgroundColor: '#47d1ac', borderRadius: 999, height: '100%' },
  progressText: { color: palette.white, fontFamily: font.bold, fontSize: 12, lineHeight: 16, minWidth: 40, textAlign: 'right' },
  progressTrack: { backgroundColor: 'rgba(255, 255, 255, 0.24)', borderRadius: 999, flex: 1, height: 8, overflow: 'hidden' },
  quickActions: { gap: 10, paddingTop: 4 },
  quietText: { color: palette.primaryDark },
  referenceCard: { flex: 1, gap: 6, minWidth: 0 },
  referenceDate: { color: palette.inkSoft, fontFamily: font.regular, fontSize: 11, lineHeight: 15 },
  referenceGrid: { flexDirection: 'row', gap: 10 },
  referenceHeading: { alignItems: 'baseline', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  referenceImage: { aspectRatio: 1, backgroundColor: palette.canvasStrong, borderRadius: 8, resizeMode: 'cover', width: '100%' },
  referenceImageBlank: {
    alignItems: 'center',
    aspectRatio: 1,
    backgroundColor: palette.canvasStrong,
    borderRadius: 8,
    justifyContent: 'center',
    width: '100%',
  },
  referenceLabel: { color: palette.ink, fontFamily: font.bold, fontSize: 13, lineHeight: 18 },
  referenceSection: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, gap: 12, padding: 14 },
  requiredLabelRow: { alignItems: 'baseline', flexDirection: 'row', gap: 4 },
  requiredMark: { color: '#d11f1f', fontFamily: font.bold, fontSize: 14, lineHeight: 18 },
  requiredMarkSection: { fontSize: 18, lineHeight: 22 },
  rolePill: {
    backgroundColor: '#e4edf8',
    borderRadius: 8,
    color: '#365486',
    fontFamily: font.bold,
    fontSize: 12,
    lineHeight: 16,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  row: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    marginBottom: 10,
    minHeight: 84,
    padding: 10,
  },
  rowText: { flex: 1, gap: 4 },
  rowLabels: { alignItems: 'flex-end', gap: 6, maxWidth: 128 },
  rowTitle: { color: palette.ink, fontFamily: font.bold, fontSize: 16, lineHeight: 21 },
  scanCandidatePrice: { color: palette.accent, fontFamily: font.bold, fontSize: 16, lineHeight: 21 },
  scanCandidateRow: { gap: 10, marginBottom: 8, minHeight: 70, padding: 8 },
  scanCandidateText: { flex: 1, gap: 1, minWidth: 0 },
  scanCandidateTitle: { color: palette.ink, fontFamily: font.bold, fontSize: 15, lineHeight: 20 },
  scanMatchRank: { color: palette.primaryDark, fontFamily: font.bold, fontSize: 12, lineHeight: 16, maxWidth: 76, textAlign: 'right' },
  scanResultActions: { flexDirection: 'row', gap: 8, paddingTop: 0 },
  scanPreview: { alignSelf: 'center', aspectRatio: 1, borderRadius: 8, height: 198, maxWidth: 250, resizeMode: 'contain', width: '100%' },
  scanSummary: { alignItems: 'center', gap: 8 },
  scanThumb: { backgroundColor: palette.canvasStrong, borderRadius: 8, height: 48, resizeMode: 'cover', width: 48 },
  scanThumbBlank: { backgroundColor: palette.canvasStrong, borderRadius: 8, height: 48, width: 48 },
  screenLead: { gap: 5 },
  searchBlock: { gap: 5 },
  searchInput: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 15, lineHeight: 20, minHeight: 42, paddingVertical: 0 },
  searchInputShell: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: '#bcc8d0',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  searchMeta: { color: palette.inkSoft, fontFamily: font.medium, fontSize: 12, lineHeight: 16, paddingHorizontal: 2 },
  searchingPhoto: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: 'rgba(21, 32, 43, 0.9)',
    borderRadius: 8,
    gap: 10,
    maxWidth: 350,
    paddingHorizontal: 20,
    paddingVertical: 18,
    width: '100%',
  },
  searchingText: { color: '#e6eef3', fontFamily: font.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  searchingTitle: { color: palette.white, fontFamily: font.bold, fontSize: 18, lineHeight: 23 },
  sectionTitle: { color: palette.ink, fontFamily: font.extraBold, fontSize: 17, lineHeight: 22, marginTop: 6 },
  selectField: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderColor: '#bcc8d0',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  selectMenu: {
    backgroundColor: palette.white,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
  },
  selectMenuContent: { gap: 4, padding: 6 },
  selectMenuScroll: { maxHeight: 228 },
  selectOption: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  selectOptionSelected: { backgroundColor: palette.primarySoft },
  selectOptionText: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  selectPlaceholder: { color: '#738191' },
  selectText: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 22 },
  shell: { backgroundColor: palette.canvas, flex: 1 },
  shutter: { alignItems: 'center', backgroundColor: palette.white, borderRadius: 40, height: 76, justifyContent: 'center', width: 76 },
  shutterCore: { backgroundColor: palette.primary, borderRadius: 29, height: 58, width: 58 },
  statusPill: { alignSelf: 'flex-start', borderRadius: 8, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 5 },
  statusPill_accent: { backgroundColor: '#fff1ea', borderColor: '#f3c8b1' },
  statusPill_neutral: { backgroundColor: '#e8eef7', borderColor: '#cdd9ea' },
  statusPill_primary: { backgroundColor: palette.primarySoft, borderColor: '#c6ded8' },
  statusPillText: { color: '#365486', fontFamily: font.bold, fontSize: 12, lineHeight: 16 },
  statusPillTextAccent: { color: '#934018' },
  supplementCameraBadge: {
    alignItems: 'center',
    backgroundColor: palette.primary,
    borderRadius: 16,
    bottom: 8,
    height: 32,
    justifyContent: 'center',
    position: 'absolute',
    right: 8,
    width: 32,
  },
  supplementPhoto: { gap: 10, paddingBottom: 4 },
  supplementPhotoEmpty: {
    alignItems: 'center',
    backgroundColor: palette.canvasStrong,
    borderRadius: 8,
    flex: 1,
    justifyContent: 'center',
  },
  supplementPhotoPreview: { borderRadius: 8, height: '100%', resizeMode: 'contain', width: '100%' },
  supplementPhotoTarget: {
    alignSelf: 'flex-start',
    backgroundColor: palette.canvasStrong,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    height: 160,
    overflow: 'hidden',
    position: 'relative',
    width: 160,
  },
  thumb: { backgroundColor: palette.canvasStrong, borderRadius: 8, height: 62, width: 62 },
  thumbBlank: { backgroundColor: palette.canvasStrong, borderRadius: 8, height: 62, width: 62 },
  title: { color: palette.ink, fontFamily: font.extraBold, fontSize: 27, lineHeight: 33 },
  topbar: {
    alignItems: 'center',
    backgroundColor: palette.white,
    borderBottomColor: palette.border,
    borderBottomWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
    paddingBottom: 11,
    paddingHorizontal: 16,
    minHeight: 64,
    paddingTop: Platform.OS === 'android' ? 12 : 9,
    zIndex: 6,
  },
  topbarTitle: { color: palette.ink, flex: 1, fontFamily: font.bold, fontSize: 16, lineHeight: 21, textAlign: 'center' },
  inlineAction: { flex: 1, minWidth: 0 },
  variantHeader: { alignItems: 'flex-start', flexDirection: 'row', gap: 10, justifyContent: 'space-between' },
  variantHeaderText: { flex: 1, gap: 3, minWidth: 0 },
  variantLabel: { color: palette.ink, flex: 1, fontFamily: font.bold, fontSize: 14, lineHeight: 20 },
  variantPrice: { color: palette.inkSoft, fontFamily: font.medium, fontSize: 12, lineHeight: 17 },
  variantPriceRow: {
    alignItems: 'center',
    borderTopColor: palette.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  variantPrices: { gap: 1 },
  variantPriceColumn: { flex: 0.76, minWidth: 0 },
  variantPriceInput: { textAlign: 'right' },
  variantRemove: {
    alignItems: 'center',
    backgroundColor: palette.canvas,
    borderColor: palette.border,
    borderRadius: 8,
    borderWidth: 1,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  variantRemoveSlot: { width: 38 },
  variantRuleColumn: { flex: 1, minWidth: 0 },
  variantSection: { backgroundColor: palette.white, borderColor: palette.border, borderRadius: 8, borderWidth: 1, gap: 10, padding: 14 },
  variantTable: { gap: 8, paddingTop: 10 },
  variantTableHeader: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 1 },
  variantTableHeading: { color: palette.inkSoft, fontFamily: font.semiBold, fontSize: 12, lineHeight: 16 },
  variantTableInput: {
    backgroundColor: palette.white,
    borderColor: '#bcc8d0',
    borderRadius: 8,
    borderWidth: 1,
    color: palette.ink,
    fontFamily: font.medium,
    fontSize: 14,
    height: 42,
    lineHeight: 19,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  variantTableRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
});
