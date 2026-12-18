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
  Users,
  Plus,
  CheckCircle2,
  Trash2,
  X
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

export default function SplitBillsScreen({ navigation }) {
  const { user } = useAuth();
  const { formatCurrency, symbol, themeColors, isDarkMode } = useSettings();

  const [splits, setSplits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState('pending'); // 'pending' | 'settled'
  const [modalOpen, setModalOpen] = useState(false);

  // Form
  const [title, setTitle] = useState('');
  const [friendName, setFriendName] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [splitWays, setSplitWays] = useState(2);
  const [customShare, setCustomShare] = useState('');
  const [direction, setDirection] = useState('owed_to_me');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'users', user.uid, 'split_bills'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setSplits(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
  }, [user]);

  const summary = useMemo(() => {
    const pending = splits.filter((s) => !s.isSettled);
    const owedToMe = pending
      .filter((s) => s.direction === 'owed_to_me')
      .reduce((sum, s) => sum + (Number(s.splitAmount) || 0), 0);
    const iOwe = pending
      .filter((s) => s.direction === 'i_owe')
      .reduce((sum, s) => sum + (Number(s.splitAmount) || 0), 0);
    return { owedToMe, iOwe, net: owedToMe - iOwe };
  }, [splits]);

  const filteredList = useMemo(() => {
    return splits.filter((s) => (filterTab === 'pending' ? !s.isSettled : s.isSettled));
  }, [splits, filterTab]);

  const computedShare = useMemo(() => {
    const t = parseFloat(totalAmount) || 0;
    if (splitWays === 0) return parseFloat(customShare) || 0;
    return t > 0 ? Math.round((t / splitWays) * 100) / 100 : 0;
  }, [totalAmount, splitWays, customShare]);

  const handleSave = async () => {
    const tNum = parseFloat(totalAmount);
    if (!title.trim() || !friendName.trim() || isNaN(tNum) || tNum <= 0 || computedShare <= 0 || !user) {
      Alert.alert('Invalid Input', 'Please enter description, friend name, and valid amount.');
      return;
    }

    setSaving(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'split_bills'), {
        title: title.trim(),
        friendName: friendName.trim(),
        totalAmount: tNum,
        splitAmount: computedShare,
        direction,
        category: 'Other',
        isSettled: false,
        settledAt: null,
        paymentMethod: null,
        createdAt: serverTimestamp(),
      });
      setModalOpen(false);
      setTitle('');
      setFriendName('');
      setTotalAmount('');
      setCustomShare('');
      setSplitWays(2);
    } catch {
      Alert.alert('Error', 'Could not save split bill.');
    } finally {
      setSaving(false);
    }
  };

  const handleSettle = (s) => {
    const isReceiving = s.direction === 'owed_to_me';
    Alert.alert(
      'Settle Split Bill',
      isReceiving
        ? `Mark ${formatCurrency(s.splitAmount)} received from ${s.friendName} and log to ledger?`
        : `Mark ${formatCurrency(s.splitAmount)} paid to ${s.friendName} and log to ledger?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Cash',
          onPress: () => confirmSettle(s, 'Cash'),
        },
        {
          text: 'Online / UPI',
          onPress: () => confirmSettle(s, 'Online / UPI'),
        },
      ]
    );
  };

  const confirmSettle = async (s, method) => {
    if (!user) return;
    const share = Number(s.splitAmount) || 0;
    const isReceiving = s.direction === 'owed_to_me';
    try {
      await addDoc(collection(db, 'users', user.uid, 'transactions'), {
        amount: isReceiving ? Math.abs(share) : -Math.abs(share),
        category: s.category || 'Other',
        description: isReceiving
          ? `Settled from ${s.friendName}: ${s.title}`
          : `Paid ${s.friendName}: ${s.title}`,
        paymentMethod: method,
        date: new Date().toISOString().split('T')[0],
        createdAt: serverTimestamp(),
        source: 'split_settlement',
        splitBillId: s.id,
      });

      await updateDoc(doc(db, 'users', user.uid, 'split_bills', s.id), {
        isSettled: true,
        settledAt: serverTimestamp(),
        paymentMethod: method,
      });
    } catch {
      Alert.alert('Error', 'Failed to settle bill.');
    }
  };

  const handleDelete = (s) => {
    Alert.alert('Delete Split', `Remove "${s.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteDoc(doc(db, 'users', user.uid, 'split_bills', s.id)),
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
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Split Bills & IOUs</Text>
          <Text style={styles.headerSub}>Track shared expenses</Text>
        </View>
        <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.addBtn}>
          <Plus size={18} color="#ffffff" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <Text style={styles.heroLabel}>NET SPLIT BALANCE</Text>
          <Text style={[styles.heroAmount, { color: summary.net >= 0 ? '#6ee7b7' : '#fca5a5' }]}>
            {formatCurrency(summary.net, { showSign: true })}
          </Text>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroStatLabel}>You Are Owed</Text>
              <Text style={[styles.heroStatVal, { color: '#6ee7b7' }]}>{formatCurrency(summary.owedToMe)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroStatLabel}>You Owe</Text>
              <Text style={[styles.heroStatVal, { color: '#fca5a5' }]}>{formatCurrency(summary.iOwe)}</Text>
            </View>
          </View>
        </View>

        <View style={[styles.tabRow, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }]}>
          {['pending', 'settled'].map((tab) => (
            <TouchableOpacity
              key={tab}
              onPress={() => setFilterTab(tab)}
              style={[styles.tabBtn, filterTab === tab && { backgroundColor: themeColors.surface }]}
            >
              <Text style={[styles.tabText, { color: filterTab === tab ? themeColors.textPrimary : '#64748b' }]}>
                {tab === 'pending' ? 'Pending' : 'Settled'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} />
        ) : filteredList.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Users size={36} color={colors.primary} />
            <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>No {filterTab} split bills</Text>
            <Text style={styles.emptySub}>Split a group dinner, trip, or bill and settle in one tap.</Text>
          </Card>
        ) : (
          <View style={{ gap: 10 }}>
            {filteredList.map((s) => {
              const isReceiving = s.direction === 'owed_to_me';
              return (
                <View key={s.id} style={[styles.splitCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
                  <View style={styles.splitTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.splitTitle, { color: themeColors.textPrimary }]}>{s.title}</Text>
                      <Text style={styles.splitSub}>
                        {s.isSettled
                          ? `Settled (${s.paymentMethod || 'Done'})`
                          : isReceiving
                          ? `${s.friendName} owes you`
                          : `You owe ${s.friendName}`}{' '}
                        • Total {formatCurrency(s.totalAmount)}
                      </Text>
                    </View>
                    <Text style={[styles.splitAmount, { color: isReceiving ? '#10b981' : '#ef4444' }]}>
                      {isReceiving ? '+' : '-'}
                      {formatCurrency(s.splitAmount)}
                    </Text>
                  </View>

                  <View style={[styles.splitActions, { borderTopColor: themeColors.border }]}>
                    {!s.isSettled ? (
                      <TouchableOpacity onPress={() => handleSettle(s)} style={styles.settleBtn}>
                        <CheckCircle2 size={14} color="#ffffff" />
                        <Text style={styles.settleBtnText}>Settle Up</Text>
                      </TouchableOpacity>
                    ) : (
                      <View />
                    )}
                    <TouchableOpacity onPress={() => handleDelete(s)} style={{ padding: 4 }}>
                      <Trash2 size={17} color="#ef4444" />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* New Split Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: themeColors.surface, borderTopColor: themeColors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>New Split Bill</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 20 }}>
              <View style={[styles.tabRow, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }]}>
                <TouchableOpacity
                  onPress={() => setDirection('owed_to_me')}
                  style={[styles.tabBtn, direction === 'owed_to_me' && { backgroundColor: themeColors.surface }]}
                >
                  <Text style={[styles.tabText, { color: direction === 'owed_to_me' ? '#10b981' : '#64748b' }]}>
                    I Paid
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setDirection('i_owe')}
                  style={[styles.tabBtn, direction === 'i_owe' && { backgroundColor: themeColors.surface }]}
                >
                  <Text style={[styles.tabText, { color: direction === 'i_owe' ? '#ef4444' : '#64748b' }]}>
                    Friend Paid
                  </Text>
                </TouchableOpacity>
              </View>

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Description (e.g., Dinner, Cab)"
                placeholderTextColor="#94a3b8"
                style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              />

              <TextInput
                value={friendName}
                onChangeText={setFriendName}
                placeholder="Friend Name (e.g., Rahul)"
                placeholderTextColor="#94a3b8"
                style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              />

              <TextInput
                value={totalAmount}
                onChangeText={setTotalAmount}
                keyboardType="numeric"
                placeholder={`Total Bill Amount (${symbol})`}
                placeholderTextColor="#94a3b8"
                style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              />

              <View style={styles.chipWrap}>
                {[
                  { ways: 2, label: '÷ 2' },
                  { ways: 3, label: '÷ 3' },
                  { ways: 4, label: '÷ 4' },
                  { ways: 0, label: 'Custom' },
                ].map((opt) => (
                  <TouchableOpacity
                    key={opt.ways}
                    onPress={() => setSplitWays(opt.ways)}
                    style={[styles.chip, splitWays === opt.ways && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, splitWays === opt.ways && styles.chipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {splitWays === 0 ? (
                <TextInput
                  value={customShare}
                  onChangeText={setCustomShare}
                  keyboardType="numeric"
                  placeholder={`Share Amount (${symbol})`}
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
              ) : (
                <Text style={[styles.sharePreview, { color: colors.primary }]}>
                  Split Share: {formatCurrency(computedShare)}
                </Text>
              )}

              <TouchableOpacity disabled={saving} onPress={handleSave} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Split Bill'}</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  addBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  content: { padding: layout.screenPaddingHorizontal, gap: 14, paddingBottom: 40 },
  heroCard: { backgroundColor: '#1e293b', borderRadius: 20, padding: 18 },
  heroLabel: { fontSize: 10, fontWeight: '800', color: '#94a3b8', letterSpacing: 1 },
  heroAmount: { fontSize: 28, fontWeight: '900', marginTop: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#334155' },
  heroStatLabel: { fontSize: 11, color: '#94a3b8', fontWeight: '600' },
  heroStatVal: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  heroDivider: { width: 1, height: 28, backgroundColor: '#334155', marginHorizontal: 12 },
  tabRow: { flexDirection: 'row', padding: 4, borderRadius: 12, gap: 4 },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  tabText: { fontSize: 13, fontWeight: '800' },
  emptyCard: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 12, color: '#94a3b8', textAlign: 'center', maxWidth: 250 },
  splitCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  splitTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  splitTitle: { fontSize: 15, fontWeight: '800' },
  splitSub: { fontSize: 11, color: '#64748b', fontWeight: '600', marginTop: 3 },
  splitAmount: { fontSize: 16, fontWeight: '900' },
  splitActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1 },
  settleBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.primary, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  settleBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 14, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, paddingVertical: 9, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center' },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#ffffff' },
  sharePreview: { fontSize: 14, fontWeight: '800', textAlign: 'center', paddingVertical: 4 },
  saveBtn: { height: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});

