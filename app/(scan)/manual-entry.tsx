import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ThemedText } from '../../components/themed-text';
import { ThemedView } from '../../components/themed-view';
import { auth, db } from '../../firebase/client';

export default function ManualEntryScreen() {
  // Core fields
  const [name, setName] = useState('');
  const [location, setLocation] = useState(''); // one of Counter, Pantry, Fridge, Freezer
  const [price, setPrice] = useState(''); // numeric string
  const [expirationDate, setExpirationDate] = useState(''); // YYYY-MM-DD
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [expirationDateObj, setExpirationDateObj] = useState<Date | null>(null);

  // Choice fields
  const usageTypes = useMemo(
    () => ['Ingredient', 'Ready-to-Eat', 'Meal Kit', 'Leftover', 'Condiment', 'Drink'],
    []
  );
  const [usageTypesSelected, setUsageTypesSelected] = useState<string[]>([]);

  const foodCategories = useMemo(
    () => [
      'Produce',
      'Meat & Seafood',
      'Dairy & Eggs',
      'Bakery & Grains',
      'Canned & Jarred',
      'Snacks',
      'Frozen',
      'Baking & Spices',
    ],
    []
  );
  const [foodCategoriesSelected, setFoodCategoriesSelected] = useState<string[]>([]);

  const mealOccasions = useMemo(
    () => ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Dessert'],
    []
  );
  const [mealOccasionsSelected, setMealOccasionsSelected] = useState<string[]>([]);

  const dietaryOptions = useMemo(
    () => ['Gluten-Free', 'Vegan', 'Vegetarian', 'Spicy', 'Healthy Choice', 'Comfort Food'],
    []
  );
  const [dietaryAttributes, setDietaryAttributes] = useState<string[]>([]);

  const [saving, setSaving] = useState(false);

  const onSave = async () => {
    if (!name.trim()) {
      Alert.alert('Missing name', 'Please enter a product name');
      return;
    }
    // Price validation: require X.XX format
    if (price) {
      const trimmed = price.trim();
      const moneyRegex = /^\d+(\.\d{2})$/;
      if (!moneyRegex.test(trimmed)) {
        Alert.alert('Invalid price format', 'Please enter price as X.XX (e.g., 3.50)');
        return;
      }
    }
    // Date validation / normalization
    if (expirationDate && !/^\d{4}-\d{2}-\d{2}$/.test(expirationDate.trim())) {
      Alert.alert('Invalid date', 'Use format YYYY-MM-DD for expiration date');
      return;
    }
    if (expirationDateObj && !expirationDate) {
      const s = expirationDateObj.toISOString().slice(0, 10);
      setExpirationDate(s);
    }
    const user = auth.currentUser;
    if (!db) {
      Alert.alert('Config error', 'Database not available. Check Firebase config in app.json.');
      return;
    }
    if (!user) {
      Alert.alert('Not signed in', 'Please sign in to save items');
      return;
    }
    setSaving(true);
    try {
      const col = collection(db, 'users', user.uid, 'items');
      await addDoc(col, {
        name: name.trim(),
        location: location || null,
        price: price ? Number(price) : null,
        expirationDate: expirationDate.trim() || null,
        usageTypes: usageTypesSelected,
        foodCategories: foodCategoriesSelected,
        mealOccasions: mealOccasionsSelected,
        dietaryAttributes: dietaryAttributes,
        createdAt: serverTimestamp(),
      });
      Alert.alert('Saved', 'Item saved to your account');
      router.replace('/');
    } catch (e: any) {
      Alert.alert('Save failed', e?.message ?? 'Please try again');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Manual Entry</ThemedText>
      <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Item name" />
        <TextInput style={styles.input} value={price} onChangeText={setPrice} placeholder="Price (X.XX)" keyboardType="decimal-pad" />
        {/* Expiration Date */}
        {Platform.OS === 'web' ? (
          <TextInput
            style={styles.input}
            value={expirationDate}
            onChangeText={setExpirationDate}
            placeholder="Expiration date (YYYY-MM-DD)"
          />
        ) : (
          <View style={{ gap: 8 }}>
            <Pressable
              style={[styles.input, styles.dateButton]}
              onPress={() => setShowDatePicker(true)}
            >
              <ThemedText>
                {expirationDate || 'Pick expiration date'}
              </ThemedText>
            </Pressable>
            {showDatePicker && (
              <DateTimePicker
                value={expirationDateObj || new Date()}
                mode="date"
                display={Platform.OS === 'ios' ? 'inline' : 'default'}
                onChange={(event: any, date?: Date) => {
                  if (Platform.OS !== 'ios') setShowDatePicker(false);
                  if (date) {
                    setExpirationDateObj(date);
                    const s = date.toISOString().slice(0, 10);
                    setExpirationDate(s);
                  }
                }}
              />
            )}
          </View>
        )}

        {/* Location selection */}
        <ThemedText style={styles.label}>Location</ThemedText>
        <View style={styles.chipsRow}>
          {['Counter', 'Pantry', 'Fridge', 'Freezer'].map((loc) => {
            const selected = location === loc;
            return (
              <Pressable
                key={loc}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() => setLocation(loc)}
              >
                <ThemedText style={[styles.chipText, selected && styles.chipTextSelected]}>{loc}</ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedText style={styles.label}>Usage Type</ThemedText>
        <View style={styles.chipsRow}>
          {usageTypes.map(u => {
            const selected = usageTypesSelected.includes(u);
            return (
              <Pressable
                key={u}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() =>
                  setUsageTypesSelected(prev =>
                    prev.includes(u) ? prev.filter(v => v !== u) : [...prev, u]
                  )
                }
              >
                <ThemedText style={[styles.chipText, selected && styles.chipTextSelected]}>{u}</ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedText style={styles.label}>Food Category</ThemedText>
        <View style={styles.chipsRow}>
          {foodCategories.map(c => {
            const selected = foodCategoriesSelected.includes(c);
            return (
              <Pressable
                key={c}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() =>
                  setFoodCategoriesSelected(prev =>
                    prev.includes(c) ? prev.filter(v => v !== c) : [...prev, c]
                  )
                }
              >
                <ThemedText style={[styles.chipText, selected && styles.chipTextSelected]}>{c}</ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedText style={styles.label}>Meal Occasion</ThemedText>
        <View style={styles.chipsRow}>
          {mealOccasions.map(m => {
            const selected = mealOccasionsSelected.includes(m);
            return (
              <Pressable
                key={m}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() =>
                  setMealOccasionsSelected(prev =>
                    prev.includes(m) ? prev.filter(v => v !== m) : [...prev, m]
                  )
                }
              >
                <ThemedText style={[styles.chipText, selected && styles.chipTextSelected]}>{m}</ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedText style={styles.label}>Dietary & Attributes</ThemedText>
        <View style={styles.chipsRow}>
          {dietaryOptions.map(opt => {
            const selected = dietaryAttributes.includes(opt);
            return (
              <Pressable
                key={opt}
                style={[styles.chip, selected && styles.chipSelected]}
                onPress={() =>
                  setDietaryAttributes(prev =>
                    prev.includes(opt) ? prev.filter(v => v !== opt) : [...prev, opt]
                  )
                }
              >
                <ThemedText style={[styles.chipText, selected && styles.chipTextSelected]}>{opt}</ThemedText>
              </Pressable>
            );
          })}
        </View>

        <Pressable style={[styles.button, saving && styles.buttonDisabled]} onPress={onSave} disabled={saving}>
          <ThemedText style={styles.buttonText}>{saving ? 'Saving…' : 'Save'}</ThemedText>
        </Pressable>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12 },
  form: { paddingBottom: 24, marginTop: 12, gap: 12 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: '#fff' },
  multiline: { height: 100, textAlignVertical: 'top' },
  button: { backgroundColor: '#34C759', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: 'white', fontWeight: '600' },
  label: { fontWeight: '600' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  chipSelected: { backgroundColor: '#34C759', borderColor: '#34C759' },
  chipText: { color: '#333' },
  chipTextSelected: { color: '#fff', fontWeight: '600' },
  dateButton: { justifyContent: 'center' },
});
