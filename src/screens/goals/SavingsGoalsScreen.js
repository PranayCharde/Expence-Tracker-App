import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ChevronLeft,
  PiggyBank,
  Plus,
  CheckCircle2,
  Trash2,
  X,
  ArrowUpRight
} from 'lucide-react-native';
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from 'firebase/firestore';
import { db } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import Card from '../../components/common/Card';
import { colors } from '../../theme/colors';
import { layout } from '../../theme/spacing';

const CATEGORIES = [
  { label: 'Emergency', color: '#ef4444' },
  { label: 'Travel', color: '#3b82f6' },
  { label: 'Gadget', color: '#8b5cf6' },
  { label: 'Vehicle', color: '#f59e0b' },
  { label: 'Education', color: '#10b981' },
  { label: 'Other', color: '#64748b' }
];

const PRESETS = [
  { title: 'Emergency Fund', category: 'Emergency', target: '100000' },
  { title: 'Vacation Trip', category: 'Travel', target: '25000' },
  { title: 'New Phone', category: 'Gadget', target: '60000' },
];

export default function SavingsGoalsScreen({ navigation }) {
  const { user } = useAuth();
  const { formatCurrency, symbol, themeColors, isDarkMode } = useSettings();

  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  // New goal form
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [savedAmount, setSavedAmount] = useState('0');
  const [category, setCategory] = useState('Emergency');
  const [saving, setSaving] = useState(false);

  // Add funds modal
  const [fundingGoal, setFundingGoal] = useState(null);
  const [fundAmount, setFundAmount] = useState('');
  const [funding, setFunding] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'users', user.uid, 'savings_goals'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setGoals(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
  }, [user]);

  const summary = useMemo(() => {
    const saved = goals.reduce((s, g) => s + (Number(g.savedAmount) || 0), 0);
    const target = goals.reduce((s, g) => s + (Number(g.targetAmount) || 0), 0);
    const pct = target > 0 ? Math.min(100, (saved / target) * 100) : 0;
    return { saved, target, pct };
  }, [goals]);

  const handleCreateGoal = async () => {
    const tNum = parseFloat(targetAmount);
    const sNum = Math.max(0, parseFloat(savedAmount) || 0);
    if (!title.trim() || isNaN(tNum) || tNum <= 0 || !user) {
      Alert.alert('Invalid Input', 'Enter a goal name and a valid target amount.');
      return;
    }

    const catColor = CATEGORIES.find((c) => c.label === category)?.color || '#3b82f6';
    setSaving(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'savings_goals'), {
        title: title.trim(),
        targetAmount: tNum,
        savedAmount: sNum,
        category,
        color: catColor,
        deadline: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setModalOpen(false);
      setTitle('');
      setTargetAmount('');
      setSavedAmount('0');
    } catch {
      Alert.alert('Error', 'Could not save goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddFunds = async () => {
    const addNum = parseFloat(fundAmount);
    if (!fundingGoal || isNaN(addNum) || addNum <= 0 || !user) {
      Alert.alert('Invalid Amount', 'Please enter a positive amount.');
      return;
    }
    setFunding(true);
    try {
      await updateDoc(doc(db, 'users', user.uid, 'savings_goals', fundingGoal.id), {
        savedAmount: (Number(fundingGoal.savedAmount) || 0) + addNum,
        updatedAt: serverTimestamp(),
      });
      setFundingGoal(null);
      setFundAmount('');
    } catch {
      Alert.alert('Error', 'Could not add funds.');
    } finally {
      setFunding(false);
    }
  };

  const handleDelete = (goal) => {
    Alert.alert('Delete Goal', `Remove "${goal.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteDoc(doc(db, 'users', user.uid, 'savings_goals', goal.id)),
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ChevronLeft size={22} color={themeColors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Savings Goals</Text>
          <Text style={styles.headerSub}>Sinking Funds & Targets</Text>
        </View>
        <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.addBtn}>
          <Plus size={18} color="#ffffff" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <Text style={styles.heroLabel}>TOTAL SAVED TOWARD GOALS</Text>
          <Text style={styles.heroAmount}>{formatCurrency(summary.saved)}</Text>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroStatLabel}>Target Total</Text>
              <Text style={styles.heroStatVal}>{formatCurrency(summary.target)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.heroStatLabel}>Completion</Text>
              <Text style={[styles.heroStatVal, { color: '#6ee7b7' }]}>{summary.pct.toFixed(0)}%</Text>
            </View>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} />
        ) : goals.length === 0 ? (
          <Card style={styles.emptyCard}>
            <PiggyBank size={36} color="#10b981" />
            <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>No savings goals yet</Text>
            <Text style={styles.emptySub}>Set a target for your emergency fund, vacation, or next big purchase.</Text>
            <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>+ Create Goal</Text>
            </TouchableOpacity>
          </Card>
        ) : (
          <View style={{ gap: 12 }}>
            {goals.map((g) => {
              const saved = Number(g.savedAmount) || 0;
              const target = Number(g.targetAmount) || 1;
              const pct = Math.min(100, (saved / target) * 100);
              const isDone = saved >= target;

              return (
                <View key={g.id} style={[styles.goalCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
                  <View style={styles.goalTop}>
                    <View style={{ flex: 1 }}>
                      <View style={[styles.catBadge, { backgroundColor: `${g.color || '#3b82f6'}18` }]}>
                        <Text style={[styles.catBadgeText, { color: g.color || '#3b82f6' }]}>{g.category || 'Goal'}</Text>
                      </View>
                      <Text style={[styles.goalTitle, { color: themeColors.textPrimary }]}>{g.title}</Text>
                    </View>
                    <TouchableOpacity onPress={() => handleDelete(g)} style={{ padding: 4 }}>
                      <Trash2 size={17} color="#ef4444" />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.amountRow}>
                    <Text style={[styles.savedVal, { color: themeColors.textPrimary }]}>
                      {formatCurrency(saved)} <Text style={styles.targetVal}>/ {formatCurrency(target)}</Text>
                    </Text>
                    <Text style={[styles.pctText, { color: isDone ? '#10b981' : colors.primary }]}>{pct.toFixed(0)}%</Text>
                  </View>

                  <View style={[styles.progressTrack, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }]}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${pct}%`, backgroundColor: isDone ? '#10b981' : g.color || colors.primary },
                      ]}
                    />
                  </View>

                  {isDone ? (
                    <View style={styles.doneRow}>
                      <CheckCircle2 size={15} color="#10b981" />
                      <Text style={styles.doneText}>Goal Reached!</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      onPress={() => {
                        setFundingGoal(g);
                        setFundAmount('');
                      }}
                      style={[styles.addFundsBtn, { backgroundColor: isDarkMode ? '#064e3b' : '#ecfdf5' }]}
                    >
                      <ArrowUpRight size={15} color="#10b981" />
                      <Text style={styles.addFundsText}>Add Funds</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* New Goal Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: themeColors.surface, borderTopColor: themeColors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>New Savings Goal</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.title}
                    onPress={() => {
                      setTitle(p.title);
                      setCategory(p.category);
                      setTargetAmount(p.target);
                    }}
                    style={[styles.presetChip, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }]}
                  >
                    <Text style={[styles.presetText, { color: themeColors.textPrimary }]}>{p.title}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Goal title (e.g., Emergency Fund)"
                placeholderTextColor="#94a3b8"
                style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  value={targetAmount}
                  onChangeText={setTargetAmount}
                  keyboardType="numeric"
                  placeholder={`Target (${symbol})`}
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
                <TextInput
                  value={savedAmount}
                  onChangeText={setSavedAmount}
                  keyboardType="numeric"
                  placeholder={`Saved (${symbol})`}
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
              </View>

              <View style={styles.chipWrap}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c.label}
                    onPress={() => setCategory(c.label)}
                    style={[styles.chip, category === c.label && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, category === c.label && styles.chipTextActive]}>{c.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity disabled={saving} onPress={handleCreateGoal} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Create Goal'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Add Funds Modal */}
      <Modal visible={!!fundingGoal} transparent animationType="fade" onRequestClose={() => setFundingGoal(null)}>
        <View style={styles.centerBackdrop}>
          <View style={[styles.centerCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>Add Funds</Text>
              <TouchableOpacity onPress={() => setFundingGoal(null)}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={fundAmount}
              onChangeText={setFundAmount}
              keyboardType="numeric"
              placeholder={`Amount (${symbol})`}
              placeholderTextColor="#94a3b8"
              style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              autoFocus
            />
            <TouchableOpacity disabled={funding} onPress={handleAddFunds} style={[styles.saveBtn, { backgroundColor: '#10b981', marginTop: 12 }]}>
              <Text style={styles.saveBtnText}>{funding ? 'Updating...' : 'Add to Goal'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  addBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' },
  content: { padding: layout.screenPaddingHorizontal, gap: 16, paddingBottom: 40 },
  heroCard: { backgroundColor: '#064e3b', borderRadius: 20, padding: 18 },
  heroLabel: { fontSize: 10, fontWeight: '800', color: '#a7f3d0', letterSpacing: 1 },
  heroAmount: { fontSize: 28, fontWeight: '900', color: '#ffffff', marginTop: 4 },
  heroRow: { flexDirection: 'row', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  heroStatLabel: { fontSize: 11, color: '#a7f3d0', fontWeight: '600' },
  heroStatVal: { fontSize: 15, fontWeight: '800', color: '#ffffff', marginTop: 2 },
  emptyCard: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 12, color: '#94a3b8', textAlign: 'center', maxWidth: 250 },
  emptyBtn: { marginTop: 8, backgroundColor: '#10b981', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  emptyBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  goalCard: { borderRadius: 16, borderWidth: 1, padding: 14 },
  goalTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  catBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, marginBottom: 4 },
  catBadgeText: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  goalTitle: { fontSize: 16, fontWeight: '800' },
  amountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10, marginBottom: 6 },
  savedVal: { fontSize: 16, fontWeight: '900' },
  targetVal: { fontSize: 12, fontWeight: '600', color: '#64748b' },
  pctText: { fontSize: 13, fontWeight: '900' },
  progressTrack: { height: 8, borderRadius: 6, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 6 },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  doneText: { fontSize: 12, fontWeight: '800', color: '#10b981' },
  addFundsBtn: { marginTop: 12, paddingVertical: 9, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  addFundsText: { fontSize: 12, fontWeight: '800', color: '#10b981' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  presetChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  presetText: { fontSize: 12, fontWeight: '700' },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 14, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: '#f1f5f9' },
  chipActive: { backgroundColor: '#10b981' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#ffffff' },
  saveBtn: { height: 48, borderRadius: 14, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  centerBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
  centerCard: { borderRadius: 20, borderWidth: 1, padding: 18 },
});

