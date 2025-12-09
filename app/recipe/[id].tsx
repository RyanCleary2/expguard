import { useLocalSearchParams } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native';
import { ThemedText } from '../../components/themed-text';
import { ThemedView } from '../../components/themed-view';
import { auth, db } from '../../firebase/client';

interface FullRecipe { title: string; ingredients: { name: string; amount: string }[]; steps: string[]; prepTime?: string; cookTime?: string; createdAt?: string; }

export default function RecipeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [recipe, setRecipe] = useState<FullRecipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const user = auth.currentUser;
        if (!user || !db || !id) { setLoading(false); return; }
        const ref = doc(db, 'users', user.uid, 'recipes', id);
        const snap = await getDoc(ref);
        if (snap.exists()) setRecipe(snap.data() as any);
        else setError('Recipe not found');
      } catch (e: any) {
        setError(e.message || 'Failed to load recipe');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  return (
    <ThemedView style={styles.container}>
      {loading ? (
        <ActivityIndicator />
      ) : error ? (
        <ThemedText style={{ color: '#FF3B30' }}>{error}</ThemedText>
      ) : !recipe ? (
        <ThemedText>Not found</ThemedText>
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          <ThemedText type="title">{recipe.title}</ThemedText>
          {(recipe.prepTime || recipe.cookTime) && (
            <ThemedText style={styles.meta}>{[recipe.prepTime && `Prep: ${recipe.prepTime}`, recipe.cookTime && `Cook: ${recipe.cookTime}`].filter(Boolean).join(' | ')}</ThemedText>
          )}
          {recipe.createdAt ? (
            <ThemedText style={styles.meta}>Saved: {new Date(recipe.createdAt).toLocaleString()}</ThemedText>
          ) : null}
          <ThemedText style={styles.sectionHeader}>Ingredients</ThemedText>
          {recipe.ingredients?.map((ing, idx) => (
            <ThemedText key={idx} style={styles.listItem}>• {ing.amount} {ing.name}</ThemedText>
          ))}
          <ThemedText style={styles.sectionHeader}>Steps</ThemedText>
          {recipe.steps?.map((st, idx) => (
            <ThemedText key={idx} style={styles.listItem}>{idx + 1}. {st}</ThemedText>
          ))}
        </ScrollView>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  meta: { marginTop: 4, color: '#BFBFBF' },
  sectionHeader: { marginTop: 12, fontWeight: '600' },
  listItem: { marginTop: 4 },
});
