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
  Repeat,
  Plus,
  CheckCircle2,
  Clock,
  AlertCircle,
  PauseCircle,
  PlayCircle,
  Trash2,
  X,
  Calendar,
  CreditCard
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
import { spacing, layout, typography } from '../../theme/spacing';

const CATEGORIES = ['Rent', 'Utilities', 'Entertainment', 'EMI / Loan', 'Insurance', 'Education', 'Other'];
const PAYMENT_MODES = ['Online / UPI', 'Card', 'Net Banking', 'Cash'];
const PRESETS = [
  { name: 'House Rent', category: 'Rent', amount: '15000', dueDay: '5' },
  { name: 'Wi-Fi', category: 'Utilities', amount: '799', dueDay: '10' },
  { name: 'Netflix', category: 'Entertainment', amount: '649', dueDay: '15' },
  { name: 'Electricity', category: 'Utilities', amount: '1500', dueDay: '12' },
];

export default function RecurringBillsScreen({ navigation }) {
  const { user } = useAuth();
  const { formatCurrency, symbol, themeColors, isDarkMode } = useSettings();

  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [payingId, setPayingId] = useState(null);

  // Form
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('5');
  const [category, setCategory] = useState('Utilities');
  const [frequency, setFrequency] = useState('monthly');
  const [paymentMethod, setPaymentMethod] = useState('Online / UPI');
  const [saving, setSaving] = useState(false);

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentMonthLabel = now.toLocaleString('en-US', { month: 'short', year: 'numeric' });
  const todayDay = now.getDate();

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'users', user.uid, 'recurring_bills'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setBills(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
  }, [user]);

  const enrichedBills = useMemo(() => {
    return bills
      .map((b) => {
        const isActive = b.isActive !== false;
        const isPaid = b.lastPaidMonth === currentMonthKey;
        const due = Number(b.dueDay) || 1;
        const diff = due - todayDay;
        let status = 'upcoming';
        if (!isActive) status = 'paused';
        else if (isPaid) status = 'paid';
        else if (diff < 0) status = 'overdue';
        else if (diff <= 3) status = 'due_soon';

        return { ...b, isActive, isPaid, diff, status };
      })
      .sort((a, b) => {
        const order = { overdue: 0, due_soon: 1, upcoming: 2, paid: 3, paused: 4 };
        if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
        return (Number(a.dueDay) || 1) - (Number(b.dueDay) || 1);
      });
  }, [bills, currentMonthKey, todayDay]);

  const summary = useMemo(() => {
    const active = enrichedBills.filter((b) => b.isActive);
    const total = active.reduce((s, b) => {
      const amt = Number(b.amount) || 0;
      if (b.frequency === 'weekly') return s + amt * 4.33;
      if (b.frequency === 'yearly') return s + amt / 12;
      return s + amt;
    }, 0);
    const paid = active.filter((b) => b.isPaid).reduce((s, b) => s + (Number(b.amount) || 0), 0);
    const due = active.filter((b) => !b.isPaid).reduce((s, b) => s + (Number(b.amount) || 0), 0);
    return { total, paid, due };
  }, [enrichedBills]);

  const handleSave = async () => {
    const num = parseFloat(amount);
    const dDay = Math.min(31, Math.max(1, parseInt(dueDay, 10) || 1));
    if (!name.trim() || isNaN(num) || num <= 0 || !user) {
      Alert.alert('Invalid Input', 'Please enter a valid bill name and amount.');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'recurring_bills'), {
        name: name.trim(),
        amount: num,
        dueDay: dDay,
        category,
        frequency,
        paymentMethod,
        isActive: true,
        lastPaidMonth: null,
        lastPaidAt: null,
        createdAt: serverTimestamp(),
      });
      setModalOpen(false);
      setName('');
      setAmount('');
    } catch (err) {
      Alert.alert('Error', 'Could not save recurring bill.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (bill) => {
    if (!user || payingId) return;
    setPayingId(bill.id);
    try {
      await addDoc(collection(db, 'users', user.uid, 'transactions'), {
        amount: -Math.abs(Number(bill.amount) || 0),
        category: bill.category || 'Utilities',
        description: `${bill.name} (Recurring)`,
        paymentMethod: bill.paymentMethod || 'Online / UPI',
        date: new Date().toISOString().split('T')[0],
        createdAt: serverTimestamp(),
        source: 'recurring_bill',
        recurringBillId: bill.id,
      });

      await updateDoc(doc(db, 'users', user.uid, 'recurring_bills', bill.id), {
        lastPaidMonth: currentMonthKey,
        lastPaidAt: serverTimestamp(),
      });
    } catch (err) {
      Alert.alert('Error', 'Failed to log payment.');
    } finally {
      setPayingId(null);
    }
  };

  const handleToggleActive = async (bill) => {
    if (!user) return;
    await updateDoc(doc(db, 'users', user.uid, 'recurring_bills', bill.id), {
      isActive: !bill.isActive,
    });
  };

  const handleDelete = (bill) => {
    Alert.alert('Delete Bill', `Remove "${bill.name}" from recurring bills?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteDoc(doc(db, 'users', user.uid, 'recurring_bills', bill.id)),
      },
    ]);
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ChevronLeft size={22} color={themeColors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Recurring Bills</Text>
          <Text style={styles.headerSub}>Subscriptions & Fixed Bills • {currentMonthLabel}</Text>
        </View>
        <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.addBtn}>
          <Plus size={18} color="#ffffff" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Summary Card */}
        <View style={styles.summaryHero}>
          <Text style={styles.heroLabel}>MONTHLY COMMITMENT</Text>
          <Text style={styles.heroAmount}>{formatCurrency(summary.total)}</Text>
          <View style={styles.heroRow}>
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Paid ({currentMonthLabel})</Text>
              <Text style={[styles.heroStatVal, { color: '#6ee7b7' }]}>{formatCurrency(summary.paid)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={styles.heroStat}>
              <Text style={styles.heroStatLabel}>Remaining Due</Text>
              <Text style={[styles.heroStatVal, { color: '#fde68a' }]}>{formatCurrency(summary.due)}</Text>
            </View>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : enrichedBills.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Repeat size={36} color={colors.primary} />
            <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>No recurring bills yet</Text>
            <Text style={styles.emptySub}>Add rent, Wi-Fi, Netflix, or EMIs to track fixed monthly commitments.</Text>
            <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>+ Add Recurring Bill</Text>
            </TouchableOpacity>
          </Card>
        ) : (
          <View style={{ gap: 10 }}>
            {enrichedBills.map((bill) => {
              const badgeColor =
                bill.status === 'overdue'
                  ? '#ef4444'
                  : bill.status === 'due_soon'
                  ? '#f59e0b'
                  : bill.status === 'paid'
                  ? '#10b981'
                  : bill.status === 'paused'
                  ? '#64748b'
                  : colors.primary;

              const badgeLabel =
                bill.status === 'overdue'
                  ? `Overdue (${Math.abs(bill.diff)}d)`
                  : bill.status === 'due_soon'
                  ? bill.diff === 0
                    ? 'Due Today'
                    : `Due in ${bill.diff}d`
                  : bill.status === 'paid'
                  ? 'Paid'
                  : bill.status === 'paused'
                  ? 'Paused'
                  : `Due Day ${bill.dueDay}`;

              return (
                <View
                  key={bill.id}
                  style={[
                    styles.billCard,
                    { backgroundColor: themeColors.surface, borderColor: themeColors.border },
                    !bill.isActive && { opacity: 0.6 },
                  ]}
                >
                  <View style={styles.billTop}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Text style={[styles.billName, { color: themeColors.textPrimary }]}>{bill.name}</Text>
                        <View style={[styles.statusBadge, { backgroundColor: `${badgeColor}18` }]}>
                          <Text style={[styles.statusBadgeText, { color: badgeColor }]}>{badgeLabel}</Text>
                        </View>
                      </View>
                      <Text style={styles.billMeta}>
                        {bill.category} • {bill.frequency || 'monthly'} • {bill.paymentMethod || 'Online / UPI'}
                      </Text>
                    </View>
                    <Text style={[styles.billAmount, { color: themeColors.textPrimary }]}>
                      {formatCurrency(bill.amount)}
                    </Text>
                  </View>

                  <View style={[styles.billActions, { borderTopColor: themeColors.border }]}>
                    {bill.isActive && !bill.isPaid ? (
                      <TouchableOpacity
                        disabled={payingId === bill.id}
                        onPress={() => handleMarkPaid(bill)}
                        style={styles.payBtn}
                      >
                        <CheckCircle2 size={14} color="#ffffff" />
                        <Text style={styles.payBtnText}>{payingId === bill.id ? 'Logging...' : 'Pay & Log'}</Text>
                      </TouchableOpacity>
                    ) : (
                      <View />
                    )}

                    <View style={{ flexDirection: 'row', gap: 12 }}>
                      <TouchableOpacity onPress={() => handleToggleActive(bill)} style={styles.iconAction}>
                        {bill.isActive ? (
                          <PauseCircle size={18} color={themeColors.textSecondary} />
                        ) : (
                          <PlayCircle size={18} color={colors.primary} />
                        )}
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => handleDelete(bill)} style={styles.iconAction}>
                        <Trash2 size={18} color="#ef4444" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Add Bill Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: themeColors.surface, borderTopColor: themeColors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>New Recurring Bill</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {PRESETS.map((p) => (
                  <TouchableOpacity
                    key={p.name}
                    onPress={() => {
                      setName(p.name);
                      setAmount(p.amount);
                      setCategory(p.category);
                      setDueDay(p.dueDay);
                    }}
                    style={[styles.presetChip, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }]}
                  >
                    <Text style={[styles.presetText, { color: themeColors.textPrimary }]}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Bill name (e.g., Netflix, Rent)"
                placeholderTextColor="#94a3b8"
                style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              />

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="numeric"
                  placeholder={`Amount (${symbol})`}
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
                <TextInput
                  value={dueDay}
                  onChangeText={setDueDay}
                  keyboardType="numeric"
                  placeholder="Due Day (1-31)"
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
              </View>

              <Text style={[styles.fieldLabel, { color: themeColors.textSecondary }]}>CATEGORY</Text>
              <View style={styles.chipWrap}>
                {CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[styles.chip, category === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, category === c && styles.chipTextActive]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { color: themeColors.textSecondary }]}>PAYMENT MODE</Text>
              <View style={styles.chipWrap}>
                {PAYMENT_MODES.map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setPaymentMethod(m)}
                    style={[styles.chip, paymentMethod === m && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, paymentMethod === m && styles.chipTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity disabled={saving} onPress={handleSave} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Recurring Bill'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: layout.screenPaddingHorizontal, gap: 16, paddingBottom: 40 },
  summaryHero: {
    backgroundColor: '#0f172a',
    borderRadius: 20,
    padding: 18,
  },
  heroLabel: { fontSize: 10, fontWeight: '800', color: '#94a3b8', letterSpacing: 1 },
  heroAmount: { fontSize: 28, fontWeight: '900', color: '#ffffff', marginTop: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#1e293b' },
  heroStat: { flex: 1 },
  heroStatLabel: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  heroStatVal: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  heroDivider: { width: 1, height: 28, backgroundColor: '#1e293b', marginHorizontal: 12 },
  emptyCard: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 12, color: '#94a3b8', textAlign: 'center', maxWidth: 250 },
  emptyBtn: { marginTop: 8, backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  emptyBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  billCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  billTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  billName: { fontSize: 15, fontWeight: '800' },
  billMeta: { fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 3 },
  billAmount: { fontSize: 16, fontWeight: '900' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  billActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1 },
  payBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#10b981', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  payBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  iconAction: { padding: 4 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  presetChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  presetText: { fontSize: 12, fontWeight: '700' },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 14, fontWeight: '600' },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, marginTop: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: '#f1f5f9' },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#ffffff' },
  saveBtn: { height: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});

