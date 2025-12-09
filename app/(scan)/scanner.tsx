import { useEffect, useState } from 'react';
import { StyleSheet, View, Pressable, Image, Alert } from 'react-native';
import { router } from 'expo-router';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import { ThemedText } from '../../components/themed-text';
import { ThemedView } from '../../components/themed-view';
import { fetchProductDetails as fetchOFF } from '../../services/openfoodfacts';
import { fetchProductDetails as fetchUPC } from '../../services/upc';
import * as Haptics from 'expo-haptics';

export default function ScannerScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [product, setProduct] = useState<{ name: string; brand?: string; image?: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [debounceAt, setDebounceAt] = useState<number>(0);
  const [torch, setTorch] = useState<boolean>(false);

  useEffect(() => {
    if (!permission?.granted) {
      requestPermission();
    }
  }, [permission]);

  const onBarcodeScanned = async ({ data }: BarcodeScanningResult) => {
    const now = Date.now();
    if (loading) return;
    // Debounce repeated frames for 1.5s
    if (now - debounceAt < 1500) return;
    if (!data) return;
    setDebounceAt(now);
    setLastCode(data);
    setLoading(true);
    try {
      Haptics.selectionAsync();
      // Prefer UPC service when API key is configured; else fallback to OFF
      const useUPC = !!process.env.EXPO_PUBLIC_UPC_API_KEY;
      const details = useUPC ? await fetchUPC(data) : await fetchOFF(data);
      if (details) {
        setProduct(details);
      } else {
        Alert.alert('Not found', 'No product found for this barcode', [
          { text: 'Manual Entry', onPress: () => router.push('/(scan)/manual-entry' as any) },
          { text: 'Scan again' },
        ]);
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to fetch product');
    } finally {
      setLoading(false);
    }
  };

  if (!permission) {
    return <ThemedView style={styles.center}><ThemedText>Checking camera permission…</ThemedText></ThemedView>;
  }
  if (!permission.granted) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText type="title">Camera access</ThemedText>
        <ThemedText>We need camera permission to scan barcodes.</ThemedText>
        <Pressable style={styles.button} onPress={requestPermission}>
          <ThemedText style={styles.buttonText}>Grant Permission</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Scan a barcode</ThemedText>
      <View style={styles.cameraWrapper}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['upc_a', 'upc_e', 'ean13'] }}
          onBarcodeScanned={onBarcodeScanned}
        >
          <View style={styles.overlay}>
            <View style={styles.scanBox} />
            <View style={styles.overlayBottom}>
              <ThemedText style={styles.statusText}>{loading ? 'Scanning…' : 'Align barcode within the box'}</ThemedText>
              <Pressable style={[styles.button, styles.torchBtn]} onPress={() => setTorch(t => !t)}>
                <ThemedText style={styles.buttonText}>{!torch ? 'Torch On' : 'Torch Off'}</ThemedText>
              </Pressable>
            </View>
          </View>
        </CameraView>
      </View>
      {product && (
        <View style={styles.result}>
          {product.image ? <Image source={{ uri: product.image }} style={styles.image} /> : null}
          <ThemedText type="subtitle">{product.name}</ThemedText>
          {product.brand ? <ThemedText>{product.brand}</ThemedText> : null}
        </View>
      )}
      <View style={styles.actions}>
        <Pressable style={styles.button} onPress={() => setProduct(null)}>
          <ThemedText style={styles.buttonText}>Clear</ThemedText>
        </Pressable>
        <Pressable style={[styles.button, styles.secondary]} onPress={() => router.push('/(scan)/manual-entry' as any)}>
          <ThemedText style={styles.buttonText}>Manual Entry</ThemedText>
        </Pressable>
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  cameraWrapper: { flex: 1, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#ddd' },
  camera: { flex: 1 },
  actions: { flexDirection: 'row', gap: 12, justifyContent: 'center', marginTop: 8 },
  button: { backgroundColor: '#0A84FF', paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10 },
  torchBtn: { backgroundColor: 'rgba(10,132,255,0.8)' },
  secondary: { backgroundColor: '#34C759' },
  buttonText: { color: '#fff', fontWeight: '600' },
  result: { alignItems: 'center', gap: 8, marginTop: 12 },
  image: { width: 120, height: 120, borderRadius: 8 },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scanBox: { width: 260, height: 160, borderWidth: 3, borderColor: '#0A84FF', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
  overlayBottom: { position: 'absolute', bottom: 24, alignItems: 'center', gap: 10 },
  statusText: { color: '#fff', fontWeight: '600' },
});
