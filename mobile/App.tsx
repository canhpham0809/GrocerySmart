import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import type { Session } from '@supabase/supabase-js';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { confirmScan, createProductFromScan, scanProduct } from './src/lib/api';
import { supabase } from './src/lib/supabase';
import type { Product, ScanCandidate, ScanResponse, Shop, ShopRole } from './src/types';

type ViewName = 'home' | 'camera' | 'products' | 'create' | 'scan-results' | 'price';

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
}: {
  compact?: boolean;
  disabled?: boolean;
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
      <Ionicons color="#1d3931" name={icon} size={24} />
    </Pressable>
  );
}

function Field({
  label,
  onChangeText,
  placeholder,
  value,
  keyboardType = 'default',
  secureTextEntry = false,
  helper,
  multiline = false,
}: {
  helper?: string;
  keyboardType?: 'default' | 'email-address' | 'numeric';
  label: string;
  multiline?: boolean;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  value: string;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'}
        autoCorrect={keyboardType !== 'email-address' && !secureTextEntry}
        keyboardType={keyboardType}
        multiline={multiline}
        onChangeText={onChangeText}
        placeholder={placeholder}
        secureTextEntry={secureTextEntry}
        style={[styles.input, multiline && styles.inputMultiline]}
        value={value}
      />
      {helper ? <Text style={styles.fieldHelper}>{helper}</Text> : null}
    </View>
  );
}

function MoneyField({
  label,
  onChangeText,
  value,
}: {
  label: string;
  onChangeText: (value: string) => void;
  value: string;
}) {
  const amount = parseMoneyInput(value);
  const quickAmounts = [10000, 20000, 50000, 100000];

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={styles.moneyInputShell}>
        <TextInput
          keyboardType="numeric"
          onChangeText={(nextValue) => onChangeText(formatMoneyInput(nextValue))}
          placeholder="0"
          style={[styles.input, styles.moneyInput]}
          value={value}
        />
        <Text style={styles.moneySuffix}>đ</Text>
      </View>
      <Text style={styles.fieldHelper}>
        {Number.isFinite(amount) ? `Số tiền sẽ lưu: ${formatPrice(amount)}` : 'Nhập số tiền, ví dụ 25.000 đ.'}
      </Text>
      <View style={styles.moneySuggestions}>
        {quickAmounts.map((quickAmount) => (
          <Pressable
            accessibilityRole="button"
            key={quickAmount}
            onPress={() => onChangeText(formatMoneyInput(quickAmount))}
            style={({ pressed }) => [styles.moneySuggestion, pressed && styles.pressed]}
          >
            <Text style={styles.moneySuggestionText}>{formatPrice(quickAmount)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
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

function ScreenToolbar({
  onBack,
  title,
}: {
  onBack: () => void;
  title: string;
}) {
  return (
    <View style={styles.screenToolbar}>
      <IconButton accessibilityLabel="Quay lại" icon="arrow-back" onPress={onBack} />
      <Text numberOfLines={1} style={styles.screenToolbarTitle}>{title}</Text>
      <View style={styles.toolbarSpacer} />
    </View>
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
      <Text style={styles.brand}>GrocerySmart</Text>
      <Text style={styles.authTitle}>Tra giá từ ảnh sản phẩm</Text>
      <Field keyboardType="email-address" label="Email" onChangeText={setEmail} placeholder="ban@cuahang.vn" value={email} />
      <Field label="Mật khẩu" onChangeText={setPassword} placeholder="Nhập mật khẩu" secureTextEntry value={password} />
      {loading ? <ActivityIndicator /> : null}
      <View style={styles.formActions}>
        <Button disabled={loading} label="Đăng nhập" onPress={() => submit('login')} />
        <Button disabled={loading} label="Tạo tài khoản chủ tiệm" onPress={() => submit('signup')} tone="quiet" />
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
      <Text style={styles.title}>Tạo cửa hàng đầu tiên</Text>
      <Field label="Tên cửa hàng" onChangeText={setName} placeholder="Tạp hóa nhà mình" value={name} />
      <View style={styles.primaryAction}>
        <Button disabled={loading} label="Tạo cửa hàng" onPress={createShop} />
      </View>
    </View>
  );
}

function CameraScreen({
  onBack,
  onScan,
}: {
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
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.45 });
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
        <Text style={styles.title}>Cần quyền camera</Text>
        <Button label="Cho phép camera" onPress={requestPermission} />
        <Button label="Quay lại" onPress={onBack} tone="quiet" />
      </View>
    );
  }

  return (
    <View style={styles.cameraPage}>
      {capturedUri ? (
        <Image source={{ uri: capturedUri }} style={styles.capturedPhoto} />
      ) : (
        <CameraView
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
            <Text style={styles.searchingTitle}>Đang tìm sản phẩm</Text>
            <Text style={styles.searchingText}>Đối chiếu ảnh vừa chụp với dữ liệu cửa hàng</Text>
            <ProgressBar progress={searchProgress} />
          </View>
        ) : null}
        {!capturedUri ? <Text style={styles.cameraHint}>Đưa sản phẩm vào giữa khung hình</Text> : <View />}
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
  initial,
  onSubmit,
}: {
  actionLabel: string;
  initial?: Partial<Product>;
  onSubmit: (payload: {
    brand?: string;
    category?: string;
    name: string;
    note?: string;
    sellingPrice: number;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [price, setPrice] = useState(initial?.selling_price === undefined ? '' : formatMoneyInput(initial.selling_price));
  const [category, setCategory] = useState(initial?.category ?? '');
  const [brand, setBrand] = useState(initial?.brand ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [busy, setBusy] = useState(false);

  async function save() {
    const sellingPrice = parseMoneyInput(price);
    if (!name.trim() || !Number.isFinite(sellingPrice)) {
      Alert.alert('Thiếu dữ liệu', 'Nhập tên sản phẩm và giá bán hợp lệ.');
      return;
    }

    setBusy(true);
    try {
      await onSubmit({
        brand: brand.trim() || undefined,
        category: category.trim() || undefined,
        name: name.trim(),
        note: note.trim() || undefined,
        sellingPrice,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Field label="Tên sản phẩm" onChangeText={setName} placeholder="Ví dụ: Sữa tươi ít đường" value={name} />
      <MoneyField label="Giá bán" onChangeText={setPrice} value={price} />
      <Field label="Danh mục" onChangeText={setCategory} placeholder="Ví dụ: Đồ uống" value={category} />
      <Field label="Thương hiệu" onChangeText={setBrand} placeholder="Nếu có" value={brand} />
      <Field label="Ghi chú" multiline onChangeText={setNote} placeholder="Quy cách, vị, dung tích..." value={note} />
      <View style={styles.primaryAction}>
        <Button disabled={busy} label={actionLabel} onPress={save} />
      </View>
    </View>
  );
}

function ProductList({
  products,
  query,
  role,
  onPrice,
  onQuery,
}: {
  onPrice: (product: Product) => void;
  onQuery: (query: string) => void;
  products: Product[];
  query: string;
  role: ShopRole;
}) {
  return (
    <View style={styles.page}>
      <Text style={styles.title}>Sản phẩm</Text>
      <Field label="Tìm theo tên" onChangeText={onQuery} placeholder="Nhập tên sản phẩm" value={query} />
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.muted}>Chưa có sản phẩm phù hợp.</Text>}
        renderItem={({ item }) => (
          <Pressable onPress={() => onPrice(item)} style={styles.row}>
            {item.main_image_url ? <Image source={{ uri: item.main_image_url }} style={styles.thumb} /> : <View style={styles.thumbBlank} />}
            <View style={styles.rowText}>
              <Text numberOfLines={2} style={styles.rowTitle}>{item.name}</Text>
              <Text style={styles.priceSmall}>{formatPrice(item.selling_price)}</Text>
            </View>
            <Text style={styles.rolePill}>{role === 'owner' ? 'Sửa' : 'Xem'}</Text>
          </Pressable>
        )}
      />
    </View>
  );
}

function ScanResults({
  canCreate,
  scan,
  onCreate,
  onExisting,
  onPick,
}: {
  canCreate: boolean;
  onCreate: () => void;
  onExisting: () => void;
  onPick: (candidate: ScanCandidate) => void;
  scan: ScanResponse;
}) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text style={styles.title}>Gợi ý từ ảnh</Text>
      {scan.croppedImageUrl ? <Image source={{ uri: scan.croppedImageUrl }} style={styles.scanPreview} /> : null}
      <Text style={styles.muted}>
        {scan.matchLevel === 'low'
          ? 'Chưa thấy kết quả đủ gần. Bạn vẫn có thể chọn hoặc tạo sản phẩm mới.'
          : 'Chọn đúng sản phẩm để hiện giá và lưu thêm dữ liệu nhận diện.'}
      </Text>
      {scan.results.map((item, index) => (
        <Pressable key={item.productId} onPress={() => onPick(item)} style={styles.row}>
          {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.thumb} /> : <View style={styles.thumbBlank} />}
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{item.name}</Text>
            <Text style={styles.priceSmall}>{formatPrice(item.price)}</Text>
          </View>
          <Text style={styles.matchRank}>{index === 0 ? 'Gần nhất' : `Gợi ý ${index + 1}`}</Text>
        </Pressable>
      ))}
      <View style={styles.formActions}>
        <Button label="Chọn sản phẩm đã có" onPress={onExisting} tone="quiet" />
        {canCreate ? <Button label="Tạo sản phẩm từ ảnh" onPress={onCreate} tone="quiet" /> : null}
      </View>
    </ScrollView>
  );
}

function PriceScreen({
  product,
  role,
  scanId,
  onConfirmed,
  onUpdated,
}: {
  onConfirmed: () => Promise<void>;
  onUpdated: () => Promise<void>;
  product: Product;
  role: ShopRole;
  scanId?: string;
}) {
  const [price, setPrice] = useState(formatMoneyInput(product.selling_price));
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Array<{
    changed_at: string;
    id: string;
    new_price: number;
    old_price: number | null;
  }>>([]);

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
    try {
      await confirmScan(scanId, product.id);
      Alert.alert('Đã lưu', 'Ảnh quét đã được thêm vào dữ liệu sản phẩm.');
      await onConfirmed();
    } catch (error) {
      Alert.alert('Không xác nhận được', (error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function updatePrice() {
    const value = parseMoneyInput(price);
    if (!Number.isFinite(value)) {
      Alert.alert('Giá không hợp lệ');
      return;
    }

    setBusy(true);
    const { error } = await supabase.rpc('update_product_price', {
      new_selling_price: value,
      target_product_id: product.id,
    });
    setBusy(false);

    if (error) {
      Alert.alert('Không sửa được giá', error.message);
      return;
    }

    await onUpdated();
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      {product.main_image_url ? <Image source={{ uri: product.main_image_url }} style={styles.productHero} /> : null}
      <Text style={styles.title}>{product.name}</Text>
      <Text style={styles.priceHero}>{formatPrice(product.selling_price)}</Text>
      {scanId ? (
        <View style={styles.primaryAction}>
          <Button disabled={busy} label="Đúng rồi, lưu ảnh học thêm" onPress={confirm} />
        </View>
      ) : null}
      {role === 'owner' ? (
        <View style={styles.priceEditor}>
          <MoneyField label="Giá mới" onChangeText={setPrice} value={price} />
          <Button disabled={busy} label="Lưu giá" onPress={updatePrice} tone="quiet" />
        </View>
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
    </ScrollView>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopId] = useState<string>();
  const [view, setView] = useState<ViewName>('home');
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState('');
  const [scan, setScan] = useState<ScanResponse>();
  const [selectedProduct, setSelectedProduct] = useState<Product>();
  const [selectedScanId, setSelectedScanId] = useState<string>();
  const [profileOpen, setProfileOpen] = useState(false);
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
    }
  }, [session]);

  useEffect(() => {
    if (activeShopId) {
      loadProducts();
    }
  }, [activeShopId, query]);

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
    let request = supabase
      .from('products')
      .select('id, shop_id, name, category, brand, selling_price, note, main_image_url')
      .eq('shop_id', activeShopId)
      .eq('is_active', true)
      .order('name')
      .limit(60);

    if (query.trim()) {
      request = request.ilike('name', `%${query.trim()}%`);
    }

    const { data, error } = await request;
    if (error) {
      Alert.alert('Không tải được sản phẩm', error.message);
      return;
    }
    setProducts((data ?? []) as Product[]);
  }

  async function submitScan(uri: string) {
    if (!activeShopId) {
      return;
    }

    try {
      const response = await scanProduct(activeShopId, uri);
      setScan(response);
      navigate('scan-results');
    } catch (error) {
      Alert.alert('Không quét được ảnh', (error as Error).message);
    }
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
    setSelectedProduct(undefined);
    setSelectedScanId(undefined);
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
      main_image_url: candidate.imageUrl,
      name: candidate.name,
      note: null,
      selling_price: candidate.price,
      shop_id: activeShopId,
    });
    setSelectedScanId(scan?.scanId);
    navigate('price');
  }

  async function createManualProduct(payload: {
    brand?: string;
    category?: string;
    name: string;
    note?: string;
    sellingPrice: number;
  }) {
    const { error } = await supabase.from('products').insert({
      brand: payload.brand,
      category: payload.category,
      name: payload.name,
      note: payload.note,
      selling_price: payload.sellingPrice,
      shop_id: activeShopId,
    });

    if (error) {
      Alert.alert('Không lưu được sản phẩm', error.message);
      return;
    }

    await loadProducts();
    replaceView('products');
  }

  async function createScannedProduct(payload: {
    brand?: string;
    category?: string;
    name: string;
    note?: string;
    sellingPrice: number;
  }) {
    if (!scan) {
      return;
    }
    try {
      await createProductFromScan(scan.scanId, payload);
      await loadProducts();
      Alert.alert('Đã lưu', 'Sản phẩm đã có ảnh và embedding đầu tiên.');
      replaceView('products');
    } catch (error) {
      Alert.alert('Không tạo được sản phẩm', (error as Error).message);
    }
  }

  if (!ready) {
    return <ActivityIndicator style={styles.center} />;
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
          <View style={styles.shopHeader}>
            <Text style={styles.shopName}>{activeShop?.name}</Text>
            <Text style={styles.muted}>{role === 'owner' ? 'Chủ tiệm' : 'Người bán phụ'}</Text>
          </View>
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
              <Button label="Đăng xuất" onPress={() => supabase.auth.signOut()} tone="quiet" />
            </View>
          </>
        ) : null}
        {view !== 'home' ? <ScreenToolbar onBack={goBack} title={screenTitle[view]} /> : null}
        {view === 'home' ? (
          <View style={styles.page}>
            <Text style={styles.title}>Tra giá nhanh</Text>
            <Button label="Chụp sản phẩm" onPress={() => navigate('camera')} />
            <Button
              label="Tìm sản phẩm"
              onPress={() => {
                setScan(undefined);
                navigate('products');
              }}
              tone="quiet"
            />
            {role === 'owner' ? (
              <Button
                label="Thêm sản phẩm thủ công"
                onPress={() => {
                  setScan(undefined);
                  navigate('create');
                }}
                tone="quiet"
              />
            ) : null}
          </View>
        ) : null}
        {view === 'camera' ? <CameraScreen onBack={goBack} onScan={submitScan} /> : null}
        {view === 'products' ? (
          <ProductList
            onPrice={(product) => {
              setSelectedProduct(product);
              setSelectedScanId(scan?.scanId);
              navigate('price');
            }}
            onQuery={setQuery}
            products={products}
            query={query}
            role={role}
          />
        ) : null}
        {view === 'create' ? (
          <ScrollView contentContainerStyle={styles.page}>
            <Text style={styles.title}>{scan ? 'Tạo sản phẩm từ ảnh' : 'Thêm sản phẩm'}</Text>
            {scan?.croppedImageUrl ? <Image source={{ uri: scan.croppedImageUrl }} style={styles.scanPreview} /> : null}
            <ProductForm
              actionLabel={scan ? 'Lưu ảnh và sản phẩm' : 'Lưu sản phẩm'}
              onSubmit={scan ? createScannedProduct : createManualProduct}
            />
          </ScrollView>
        ) : null}
        {view === 'scan-results' && scan ? (
          <ScanResults
            canCreate={role === 'owner'}
            onCreate={() => navigate('create')}
            onExisting={() => navigate('products')}
            onPick={showCandidate}
            scan={scan}
          />
        ) : null}
        {view === 'price' && selectedProduct ? (
          <PriceScreen
            onConfirmed={async () => {
              await loadProducts();
              goHome();
            }}
            onUpdated={async () => {
              await loadProducts();
              replaceView('products');
            }}
            product={selectedProduct}
            role={role}
            scanId={selectedScanId}
          />
        ) : null}
        {view !== 'home' && view !== 'camera' ? (
          <View style={styles.footer}>
            <View style={styles.footerButtonWide}>
              <Button label="Chụp tiếp" onPress={() => navigate('camera')} />
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  auth: { flex: 1, gap: 14, justifyContent: 'center', paddingBottom: 32, paddingHorizontal: 22, paddingTop: 28 },
  authTitle: { color: '#39424e', fontSize: 20, fontWeight: '600' },
  brand: { color: '#0b5d48', fontSize: 34, fontWeight: '800' },
  button: { alignItems: 'center', borderRadius: 8, justifyContent: 'center', minHeight: 50, paddingHorizontal: 16, paddingVertical: 12 },
  buttonCompact: { minHeight: 40, paddingHorizontal: 11, paddingVertical: 8 },
  button_danger: { backgroundColor: '#b42318' },
  button_primary: { backgroundColor: '#0b5d48' },
  button_quiet: { backgroundColor: '#dfe8e4' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  camera: { flex: 1 },
  cameraActions: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between', paddingBottom: 8 },
  cameraHint: { alignSelf: 'center', backgroundColor: 'rgba(19, 25, 32, 0.72)', borderRadius: 8, color: '#fff', fontSize: 16, padding: 12 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between', paddingBottom: 18, paddingHorizontal: 16, paddingTop: 18 },
  cameraPage: { flex: 1 },
  capturedPhoto: { backgroundColor: '#131920', flex: 1, resizeMode: 'contain' },
  center: { flex: 1, justifyContent: 'center', padding: 20 },
  disabled: { opacity: 0.55 },
  field: { gap: 7, marginBottom: 12 },
  fieldHelper: { color: '#586574', fontSize: 13, lineHeight: 18 },
  fieldLabel: { color: '#26313d', fontSize: 14, fontWeight: '700' },
  footer: { backgroundColor: '#f7f5ef', borderTopColor: '#d8ddd9', borderTopWidth: 1, flexDirection: 'row', gap: 10, paddingBottom: 18, paddingHorizontal: 16, paddingTop: 12 },
  footerButtonWide: { flex: 1 },
  form: { gap: 2 },
  formActions: { gap: 10, paddingTop: 4 },
  iconButton: { alignItems: 'center', backgroundColor: '#dfe8e4', borderRadius: 8, height: 44, justifyContent: 'center', width: 44 },
  input: { backgroundColor: '#fff', borderColor: '#b9c7c0', borderRadius: 8, borderWidth: 1, color: '#131920', fontSize: 17, minHeight: 52, paddingHorizontal: 13, paddingVertical: 11 },
  inputMultiline: { minHeight: 92, paddingTop: 13, textAlignVertical: 'top' },
  historyPrice: { color: '#26313d', fontSize: 15, fontWeight: '700' },
  historyRow: { backgroundColor: '#fff', borderColor: '#d8ddd9', borderRadius: 8, borderWidth: 1, gap: 4, padding: 10 },
  matchRank: { color: '#0b5d48', fontWeight: '800', textAlign: 'right' },
  moneyInput: { flex: 1, paddingRight: 40 },
  moneyInputShell: { justifyContent: 'center', position: 'relative' },
  moneySuffix: { color: '#334155', fontSize: 17, fontWeight: '700', position: 'absolute', right: 14 },
  moneySuggestion: { backgroundColor: '#eef4f1', borderColor: '#c4d8cf', borderRadius: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8 },
  moneySuggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moneySuggestionText: { color: '#1d3931', fontSize: 13, fontWeight: '700' },
  muted: { color: '#586574', fontSize: 14 },
  page: { flexGrow: 1, gap: 12, paddingBottom: 28, paddingHorizontal: 18, paddingTop: 18 },
  pressed: { opacity: 0.82 },
  priceEditor: { backgroundColor: '#fff', borderColor: '#d8ddd9', borderRadius: 8, borderWidth: 1, gap: 4, padding: 12 },
  priceHero: { color: '#b93815', fontSize: 42, fontWeight: '900' },
  priceSmall: { color: '#b93815', fontSize: 18, fontWeight: '800' },
  primaryAction: { paddingTop: 4 },
  profileBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(19, 25, 32, 0.12)', zIndex: 4 },
  profileMenu: { backgroundColor: '#fff', borderColor: '#d8ddd9', borderRadius: 8, borderWidth: 1, elevation: 6, gap: 6, padding: 14, position: 'absolute', right: 16, shadowColor: '#131920', shadowOffset: { height: 5, width: 0 }, shadowOpacity: 0.14, shadowRadius: 14, top: Platform.OS === 'android' ? 84 : 78, width: 280, zIndex: 5 },
  profileMeta: { color: '#586574', fontSize: 14 },
  profileTitle: { color: '#131920', fontSize: 16, fontWeight: '800' },
  productHero: { alignSelf: 'center', aspectRatio: 1, borderRadius: 8, height: 220, resizeMode: 'cover' },
  progressBlock: { alignItems: 'center', flexDirection: 'row', gap: 10, width: '100%' },
  progressFill: { backgroundColor: '#37c693', borderRadius: 999, height: '100%' },
  progressText: { color: '#fff', fontSize: 13, fontWeight: '800', minWidth: 40, textAlign: 'right' },
  progressTrack: { backgroundColor: 'rgba(255, 255, 255, 0.24)', borderRadius: 999, flex: 1, height: 8, overflow: 'hidden' },
  quietText: { color: '#1d3931' },
  rolePill: { backgroundColor: '#edf1f8', borderRadius: 8, color: '#365486', overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 },
  row: { alignItems: 'center', backgroundColor: '#fff', borderColor: '#d8ddd9', borderRadius: 8, borderWidth: 1, flexDirection: 'row', gap: 12, marginBottom: 10, minHeight: 86, padding: 10 },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { color: '#131920', fontSize: 17, fontWeight: '700' },
  scanPreview: { alignSelf: 'center', aspectRatio: 1, borderRadius: 8, height: 300, maxWidth: 340, resizeMode: 'contain', width: '100%' },
  screenToolbar: { alignItems: 'center', borderBottomColor: '#d8ddd9', borderBottomWidth: 1, flexDirection: 'row', gap: 10, minHeight: 58, paddingHorizontal: 14, paddingVertical: 7 },
  screenToolbarTitle: { color: '#26313d', flex: 1, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  searchingPhoto: { alignItems: 'center', alignSelf: 'center', backgroundColor: 'rgba(19, 25, 32, 0.86)', borderRadius: 8, gap: 10, maxWidth: 350, paddingHorizontal: 20, paddingVertical: 18, width: '100%' },
  searchingText: { color: '#eef4f1', fontSize: 14, textAlign: 'center' },
  searchingTitle: { color: '#fff', fontSize: 19, fontWeight: '800' },
  sectionTitle: { color: '#131920', fontSize: 18, fontWeight: '800', marginTop: 6 },
  shell: { backgroundColor: '#f7f5ef', flex: 1 },
  shopHeader: { flex: 1, gap: 1 },
  shopName: { color: '#131920', fontSize: 19, fontWeight: '800' },
  shutter: { alignItems: 'center', backgroundColor: '#fff', borderRadius: 40, height: 76, justifyContent: 'center', width: 76 },
  shutterCore: { backgroundColor: '#0b5d48', borderRadius: 29, height: 58, width: 58 },
  thumb: { backgroundColor: '#e9ece9', borderRadius: 8, height: 64, width: 64 },
  thumbBlank: { backgroundColor: '#e9ece9', borderRadius: 8, height: 64, width: 64 },
  title: { color: '#131920', fontSize: 28, fontWeight: '900' },
  toolbarSpacer: { height: 44, width: 44 },
  topbar: { alignItems: 'center', borderBottomColor: '#d8ddd9', borderBottomWidth: 1, flexDirection: 'row', gap: 12, justifyContent: 'space-between', paddingBottom: 12, paddingHorizontal: 16, paddingTop: Platform.OS === 'android' ? 18 : 12, zIndex: 6 },
});
