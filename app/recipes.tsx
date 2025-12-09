import Constants from 'expo-constants';
import { router } from 'expo-router';
import { addDoc, collection, onSnapshot, query } from 'firebase/firestore';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '../components/themed-text';
import { ThemedView } from '../components/themed-view';
import { auth, db } from '../firebase/client';

interface ItemDoc { id: string; name: string; location?: string; consumed?: boolean; percentUsed?: number; }
interface Idea { title: string; description: string; }
interface FullRecipe { title: string; ingredients: { name: string; amount: string }[]; steps: string[]; prepTime?: string; cookTime?: string; }

export default function RecipesScreen() {
  const [items, setItems] = useState<ItemDoc[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [fullRecipe, setFullRecipe] = useState<FullRecipe | null>(null);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [loadingRecipe, setLoadingRecipe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIdeaTitle, setSelectedIdeaTitle] = useState<string | null>(null);
  const [addingToCart, setAddingToCart] = useState(false);
  const [missingSelection, setMissingSelection] = useState<Set<string>>(new Set());
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [savedRecipeId, setSavedRecipeId] = useState<string | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user || !db) return;
    const col = collection(db, 'users', user.uid, 'items');
    const q = query(col);
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) as ItemDoc[];
      setItems(data.filter(d => !d.consumed));
    });
    return () => unsub();
  }, []);

  const availableNames = useMemo(() => items.map(i => i.name).filter(Boolean), [items]);
  const availableSet = useMemo(() => new Set(availableNames.map(n => n.trim().toLowerCase())), [availableNames]);

  const toggleSelect = (id: string) => {
    setFullRecipe(null);
    setIdeas([]);
    setError(null);
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  // Resolve Gemini API key from multiple sources (env & expo.extra)
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY
    || process.env.EXPO_PUBLIC_GOOGLE_GENERATIVE_AI_API_KEY
    || (Constants?.expoConfig?.extra as any)?.EXPO_PUBLIC_GEMINI_API_KEY
    || (Constants?.expoConfig?.extra as any)?.EXPO_PUBLIC_GOOGLE_GENERATIVE_AI_API_KEY;

  useEffect(() => {
    if (__DEV__) {
      if (apiKey) {
        console.log('[Recipes] Gemini key resolved:', apiKey.substring(0, 6) + '…');
      } else {
        console.warn('[Recipes] Gemini API key not found. Set EXPO_PUBLIC_GEMINI_API_KEY or EXPO_PUBLIC_GOOGLE_GENERATIVE_AI_API_KEY.');
      }
    }
  }, [apiKey]);

  const extractJSON = (raw: string): any => {
    const original = raw;
    if (__DEV__) {
      console.log('[Recipes] Raw candidate text length:', raw.length);
      console.log('[Recipes] Raw candidate preview:', raw.slice(0, 300));
    }
    const tryParse = (str: string): any => {
      try { return JSON.parse(str); } catch { return null; }
    };
    // 1. If content contains fenced code block with json
    const fenceMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      const fenced = fenceMatch[1].trim();
      const parsed = tryParse(fenced);
      if (parsed) return parsed;
    }
    // 2. Remove markdown formatting / leading explanation lines
    raw = raw.replace(/^.*?(\{[\s\S]*)$/m, '$1');
    // 3. Attempt direct parse
    const direct = tryParse(raw.trim());
    if (direct) return direct;
    // 4. Find first balanced JSON object or array
    const objectStart = raw.indexOf('{');
    const arrayStart = raw.indexOf('[');
    let start = -1;
    if (objectStart !== -1 && (arrayStart === -1 || objectStart < arrayStart)) start = objectStart; else start = arrayStart;
    if (start !== -1) {
      // Scan to find matching closing brace/bracket using stack
      const stack: string[] = [];
      for (let i = start; i < raw.length; i++) {
        const ch = raw[i];
        if (ch === '{' || ch === '[') stack.push(ch);
        else if (ch === '}' || ch === ']') {
          const last = stack[stack.length - 1];
          if ((last === '{' && ch === '}') || (last === '[' && ch === ']')) stack.pop();
          if (stack.length === 0) {
            const fragment = raw.slice(start, i + 1);
            const parsed = tryParse(fragment);
            if (parsed) return parsed;
            break;
          }
        }
      }
    }
    // 5. Sanitize: remove trailing commas and comments
    const sanitized = raw
      // Remove single-line // comments
      .replace(/\/\/[^\n]*$/gm, '')
      // Remove trailing commas before closing } or ]
      .replace(/,\s*([}\]])/g, '$1');
    const sanitizedParsed = tryParse(sanitized);
    if (sanitizedParsed) return sanitizedParsed;
    throw new Error('Failed to parse JSON response');
  };

  const ingredientList = useMemo(() => {
    return items.filter(i => selected.has(i.id)).map(i => i.name);
  }, [items, selected]);

  const fetchIdeas = async () => {
    setLoadingIdeas(true);
    setError(null);
    setIdeas([]);
    setFullRecipe(null);
    if (!apiKey) {
      setError('Missing Gemini API key. Set EXPO_PUBLIC_GEMINI_API_KEY');
      setLoadingIdeas(false);
      return;
    }
    try {
      const prompt = `Given these core ingredients: ${ingredientList.join(', ')}. Suggest 5 creative recipe ideas that prioritize using these items, and you MAY include reasonable additional/common ingredients (e.g., salt, pepper, oils, spices, broths, aromatics, small additions) as needed. Return ONLY JSON in this exact shape: {"recipes":[{"title":"...","description":"..."}]}. No markdown, no prose.`;
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      const data = await res.json();
      if (__DEV__) console.log('[Recipes] Ideas raw response:', JSON.stringify(data).slice(0, 500));
      const allTexts: string[] = [];
      data.candidates?.forEach((cand: any) => cand.content?.parts?.forEach((p: any) => { if (p.text) allTexts.push(p.text); }));
      const combined = allTexts.join('\n');
      let parsed: any;
      try {
        parsed = extractJSON(combined);
      } catch (parseErr: any) {
        console.warn('[Recipes] Parse error (ideas):', parseErr.message);
        setError('Parse error generating ideas. Raw preview: ' + combined.slice(0, 120));
        setIdeas([]);
        return;
      }
      setIdeas(Array.isArray(parsed.recipes) ? parsed.recipes.slice(0, 5) : []);
    } catch (e: any) {
      setError(e.message || 'Failed fetching ideas');
    } finally {
      setLoadingIdeas(false);
    }
  };

  const fetchFullRecipe = async (idea: Idea) => {
    if (loadingRecipe) return;
    setSelectedIdeaTitle(idea.title);
    setLoadingRecipe(true);
    setError(null);
    setFullRecipe(null);
    if (!apiKey) {
      setError('Missing Gemini API key. Set EXPO_PUBLIC_GEMINI_API_KEY');
      setLoadingRecipe(false);
      return;
    }
    try {
      const prompt = `Generate a detailed recipe for ${idea.title}. Prioritize using these core ingredients: ${ingredientList.join(', ')}. You MAY include reasonable additional/common ingredients (e.g., salt, pepper, oils, spices, broths, aromatics, small additions) as needed to complete the dish. Return ONLY JSON in this exact shape: {"title":"...","ingredients":[{"name":"","amount":""}],"steps":["..."],"prepTime":"","cookTime":""}. No markdown, no prose.`;
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      const data = await res.json();
      if (__DEV__) console.log('[Recipes] Full recipe raw response:', JSON.stringify(data).slice(0, 500));
      const allTexts: string[] = [];
      data.candidates?.forEach((cand: any) => cand.content?.parts?.forEach((p: any) => { if (p.text) allTexts.push(p.text); }));
      const combined = allTexts.join('\n');
      let parsed: any;
      try {
        parsed = extractJSON(combined);
      } catch (parseErr: any) {
        console.warn('[Recipes] Parse error (full recipe):', parseErr.message);
        setError('Parse error generating recipe. Raw preview: ' + combined.slice(0, 120));
        setFullRecipe(null);
        return;
      }
      setFullRecipe(parsed as FullRecipe);
    } catch (e: any) {
      setError(e.message || 'Failed fetching recipe');
    } finally {
      setLoadingRecipe(false);
    }
  };

  // When a full recipe is loaded, preselect missing ingredients
  useEffect(() => {
    if (!fullRecipe) {
      setMissingSelection(new Set());
      return;
    }
    const miss = new Set<string>();
    fullRecipe.ingredients?.forEach((ing) => {
      const nm = (ing.name || '').trim().toLowerCase();
      if (!availableSet.has(nm)) miss.add(ing.name);
    });
    setMissingSelection(miss);
  }, [fullRecipe, availableSet]);

  const toggleMissing = (name: string) => {
    setMissingSelection(prev => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name); else next.add(name);
      return next;
    });
  };

  const addSelectedToShopping = async () => {
    if (!fullRecipe || missingSelection.size === 0) return;
    const user = auth.currentUser;
    if (!user || !db) return;
    setAddingToCart(true);
    try {
      const shoppingCol = collection(db, 'users', user.uid, 'shopping');
      const toAdd = fullRecipe.ingredients.filter(ing => missingSelection.has(ing.name));
      for (const ing of toAdd) {
        await addDoc(shoppingCol, {
          name: ing.name,
          amount: ing.amount || '',
          price: null,
          recipeTitle: fullRecipe.title,
          addedAt: new Date().toISOString(),
          status: 'pending',
        });
      }
      setError(null);
    } catch (e: any) {
      setError(e.message || 'Failed to add to shopping list');
    } finally {
      setAddingToCart(false);
    }
  };

  const saveCurrentRecipe = async () => {
    if (!fullRecipe) return;
    const user = auth.currentUser;
    if (!user || !db) return;
    setSavingRecipe(true);
    try {
      const recCol = collection(db, 'users', user.uid, 'recipes');
      const idea = ideas.find((i) => i.title === selectedIdeaTitle);
      const docRef = await addDoc(recCol, {
        title: fullRecipe.title,
        ingredients: fullRecipe.ingredients,
        steps: fullRecipe.steps,
        prepTime: fullRecipe.prepTime || null,
        cookTime: fullRecipe.cookTime || null,
        fromIngredients: ingredientList,
        ideaDescription: idea?.description || null,
        createdAt: new Date().toISOString(),
      });
      setSavedRecipeId(docRef.id);
    } catch (e: any) {
      setError(e.message || 'Failed to save recipe');
    } finally {
      setSavingRecipe(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <ThemedText type="title">Recipes</ThemedText>
      <Pressable style={[styles.actionButton]} onPress={() => router.push('/recipes-saved' as any)}>
        <ThemedText style={styles.buttonText}>View Saved Recipes</ThemedText>
      </Pressable>
      <ThemedText>Select ingredients to generate recipe ideas.</ThemedText>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 12 }}>
        <View style={styles.ingredientsWrap}>
          {items.map(it => {
            const active = selected.has(it.id);
            return (
              <Pressable key={it.id} onPress={() => toggleSelect(it.id)} style={[styles.ingredientChip, active && styles.ingredientChipActive]}>
                <ThemedText style={active ? styles.ingredientActiveText : undefined}>{it.name}</ThemedText>
              </Pressable>
            );
          })}
        </View>
        <Pressable disabled={loadingIdeas || ingredientList.length === 0} onPress={fetchIdeas} style={[styles.actionButton, (loadingIdeas || ingredientList.length === 0) && styles.disabled]}>
          <ThemedText style={styles.buttonText}>{loadingIdeas ? 'Generating…' : 'Get Ideas'}</ThemedText>
        </Pressable>
        {error && <ThemedText style={{ color: '#FF3B30', marginTop: 8 }}>{error}</ThemedText>}
        {ideas.length > 0 && !fullRecipe && (
          <View style={{ marginTop: 16 }}>
            <ThemedText type="subtitle">Ideas</ThemedText>
            {ideas.map(idea => {
              const disabled = loadingRecipe;
              const selected = selectedIdeaTitle === idea.title && loadingRecipe;
              return (
                <Pressable
                  key={idea.title}
                  disabled={disabled}
                  style={[styles.ideaCard, selected && styles.ideaCardSelected, disabled && styles.disabled]}
                  onPress={() => fetchFullRecipe(idea)}
                >
                  <ThemedText style={styles.ideaTitle}>{idea.title}</ThemedText>
                  <ThemedText style={styles.ideaDesc}>{idea.description}</ThemedText>
                </Pressable>
              );
            })}
          </View>
        )}
        {loadingRecipe && <ActivityIndicator style={{ marginTop: 16 }} />}
        {fullRecipe && (
          <View style={{ marginTop: 16 }}>
            <ThemedText type="subtitle">{fullRecipe.title}</ThemedText>
            {(fullRecipe.prepTime || fullRecipe.cookTime) && (
              <ThemedText style={styles.meta}>{[fullRecipe.prepTime && `Prep: ${fullRecipe.prepTime}`, fullRecipe.cookTime && `Cook: ${fullRecipe.cookTime}`].filter(Boolean).join(' | ')}</ThemedText>
            )}
            <ThemedText style={styles.sectionHeader}>Ingredients</ThemedText>
            {fullRecipe.ingredients?.map((ing, idx) => (
              <ThemedText key={idx} style={styles.listItem}>• {ing.amount} {ing.name}</ThemedText>
            ))}
            <View style={{ marginTop: 8, flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              <Pressable disabled={savingRecipe} onPress={saveCurrentRecipe} style={[styles.actionButton, savingRecipe && styles.disabled]}>
                <ThemedText style={styles.buttonText}>{savedRecipeId ? 'Saved!' : savingRecipe ? 'Saving…' : 'Save Recipe'}</ThemedText>
              </Pressable>
              {savedRecipeId ? (
                <Pressable onPress={() => router.push(`/recipe/${savedRecipeId}` as any)} style={[styles.actionButton]}>
                  <ThemedText style={styles.buttonText}>Open Saved</ThemedText>
                </Pressable>
              ) : null}
            </View>
            {/* Missing ingredients selection */}
            <ThemedText style={styles.sectionHeader}>Missing Ingredients</ThemedText>
            {fullRecipe.ingredients?.filter(ing => !availableSet.has((ing.name || '').trim().toLowerCase())).length ? (
              <View style={{ marginTop: 8 }}>
                {fullRecipe.ingredients
                  .filter(ing => !availableSet.has((ing.name || '').trim().toLowerCase()))
                  .map((ing, idx) => {
                    const active = missingSelection.has(ing.name);
                    return (
                      <Pressable key={idx} onPress={() => toggleMissing(ing.name)} style={styles.missingRow}>
                        <View style={[styles.checkbox, active && styles.checkboxActive]} />
                        <View style={{ flex: 1 }}>
                          <ThemedText style={styles.listItem}>{ing.name}</ThemedText>
                          {ing.amount ? <ThemedText style={styles.meta}>{ing.amount}</ThemedText> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                <Pressable disabled={addingToCart || missingSelection.size === 0} onPress={addSelectedToShopping} style={[styles.actionButton, (addingToCart || missingSelection.size === 0) && styles.disabled]}> 
                  <ThemedText style={styles.buttonText}>{addingToCart ? 'Adding…' : 'Add Selected to Shopping List'}</ThemedText>
                </Pressable>
              </View>
            ) : (
              <ThemedText style={styles.meta}>You have all ingredients.</ThemedText>
            )}
            <ThemedText style={styles.sectionHeader}>Steps</ThemedText>
            {fullRecipe.steps?.map((st, idx) => (
              <ThemedText key={idx} style={styles.listItem}>{idx + 1}. {st}</ThemedText>
            ))}
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24 },
  ingredientsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  ingredientChip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: '#ccc' },
  ingredientChipActive: { backgroundColor: '#0A84FF', borderColor: '#0A84FF' },
  ingredientActiveText: { color: 'white', fontWeight: '600' },
  actionButton: { marginTop: 12, backgroundColor: '#34C759', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  buttonText: { color: 'white', fontWeight: '600' },
  ideaCard: { marginTop: 12, borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12 },
  ideaCardSelected: { borderColor: '#0A84FF' },
  ideaTitle: { fontWeight: '600', marginBottom: 4 },
  ideaDesc: { color: '#555' },
  meta: { marginTop: 4, color: '#BFBFBF' },
  sectionHeader: { marginTop: 12, fontWeight: '600' },
  listItem: { marginTop: 4 },
  missingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  checkbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: '#BFBFBF' },
  checkboxActive: { backgroundColor: '#0A84FF', borderColor: '#0A84FF' },
});
