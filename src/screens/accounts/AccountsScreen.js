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
  Landmark,
  CreditCard,
  Smartphone,
  Plus,
  Trash2,
  X,
  ArrowUpRight,
  ArrowDownLeft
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

const ACCOUNT_TYPES = [
  { id: 'bank', label: 'Bank', color: '#3b82f6' },
  { id: 'upi_wallet', label: 'UPI Wallet', color: '#10b981' },
  { id: 'credit_card', label: 'Credit Card', color: '#8b5cf6' }
];

export default function AccountsScreen({ navigation }) {
  const { user } = useAuth();
  const { formatCurrency, symbol, themeColors, isDarkMode } = useSettings();

  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  // Add form
  const [name, setName] = useState('');
  const [type, setType] = useState('bank');
  const [balance, setBalance] = useState('');
  const [last4, setLast4] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick adjust
  const [adjustAcc, setAdjustAcc] = useState(null);
  const [adjustMode, setAdjustMode] = useState('add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'users', user.uid, 'accounts'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return unsub;
  }, [user]);

  const summary = useMemo(() => {
    const bankAndUpi = accounts
      .filter((a) => a.type !== 'credit_card')
      .reduce((s, a) => s + (Number(a.balance) || 0), 0);
    const cards = accounts
      .filter((a) => a.type === 'credit_card')
      .reduce((s, a) => s + (Number(a.balance) || 0), 0);
    return { bankAndUpi, cards, net: bankAndUpi - cards };
  }, [accounts]);

  const handleSave = async () => {
    const balNum = parseFloat(balance) || 0;
    if (!name.trim() || !user) {
      Alert.alert('Invalid Input', 'Please enter an account name.');
      return;
    }
    const meta = ACCOUNT_TYPES.find((t) => t.id === type) || ACCOUNT_TYPES[0];
    setSaving(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'accounts'), {
        name: name.trim(),
        type,
        balance: balNum,
        last4: last4.trim().slice(-4),
        color: meta.color,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setModalOpen(false);
      setName('');
      setBalance('');
      setLast4('');
    } catch {
      Alert.alert('Error', 'Could not save account.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjust = async () => {
    const amt = parseFloat(adjustAmount);
    if (!adjustAcc || isNaN(amt) || amt <= 0 || !user) return;
    setAdjusting(true);
    try {
      const curr = Number(adjustAcc.balance) || 0;
      const next = adjustMode === 'add' ? curr + amt : curr - amt;
      await updateDoc(doc(db, 'users', user.uid, 'accounts', adjustAcc.id), {
        balance: next,
        updatedAt: serverTimestamp(),
      });
      setAdjustAcc(null);
      setAdjustAmount('');
    } catch {
      Alert.alert('Error', 'Could not update balance.');
    } finally {
      setAdjusting(false);
    }
  };

  const handleDelete = (acc) => {
    Alert.alert('Remove Account', `Delete "${acc.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteDoc(doc(db, 'users', user.uid, 'accounts', acc.id)),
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
          <Text style={[styles.headerTitle, { color: themeColors.textPrimary }]}>Bank & Card Accounts</Text>
          <Text style={styles.headerSub}>Track multiple digital balances</Text>
        </View>
        <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.addBtn}>
          <Plus size={18} color="#ffffff" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <Text style={styles.heroLabel}>NET DIGITAL BALANCE</Text>
          <Text style={styles.heroAmount}>{formatCurrency(summary.net)}</Text>
          <View style={styles.heroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroStatLabel}>Bank & UPI</Text>
              <Text style={[styles.heroStatVal, { color: '#6ee7b7' }]}>{formatCurrency(summary.bankAndUpi)}</Text>
            </View>
            <View style={styles.heroDivider} />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroStatLabel}>Card Dues</Text>
              <Text style={[styles.heroStatVal, { color: '#ddd6fe' }]}>{formatCurrency(summary.cards)}</Text>
            </View>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} />
        ) : accounts.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Landmark size={36} color={colors.primary} />
            <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>No accounts added</Text>
            <Text style={styles.emptySub}>Add your HDFC, SBI, UPI wallet, or credit cards.</Text>
            <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.emptyBtn}>
              <Text style={styles.emptyBtnText}>+ Add Account</Text>
            </TouchableOpacity>
          </Card>
        ) : (
          <View style={{ gap: 10 }}>
            {accounts.map((acc) => {
              const isCard = acc.type === 'credit_card';
              const Icon = acc.type === 'credit_card' ? CreditCard : acc.type === 'upi_wallet' ? Smartphone : Landmark;
              return (
                <View key={acc.id} style={[styles.accCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
                  <View style={styles.accTop}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <View style={[styles.iconBox, { backgroundColor: `${acc.color || '#3b82f6'}18` }]}>
                        <Icon size={18} color={acc.color || '#3b82f6'} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.accName, { color: themeColors.textPrimary }]}>{acc.name}</Text>
                        <Text style={styles.accMeta}>
                          {ACCOUNT_TYPES.find((t) => t.id === acc.type)?.label || 'Bank'}
                          {acc.last4 ? ` • •••• ${acc.last4}` : ''}
                        </Text>
                      </View>
                    </View>
                    <TouchableOpacity onPress={() => handleDelete(acc)} style={{ padding: 4 }}>
                      <Trash2 size={17} color="#ef4444" />
                    </TouchableOpacity>
                  </View>

                  <Text style={[styles.accBalance, { color: themeColors.textPrimary }]}>
                    {formatCurrency(acc.balance)}
                  </Text>

                  <View style={styles.accActions}>
                    <TouchableOpacity
                      onPress={() => {
                        setAdjustAcc(acc);
                        setAdjustMode('add');
                        setAdjustAmount('');
                      }}
                      style={[styles.adjBtn, { backgroundColor: isDarkMode ? '#064e3b' : '#ecfdf5' }]}
                    >
                      <ArrowUpRight size={14} color="#10b981" />
                      <Text style={[styles.adjText, { color: '#10b981' }]}>{isCard ? '+ Charge' : '+ Deposit'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        setAdjustAcc(acc);
                        setAdjustMode('sub');
                        setAdjustAmount('');
                      }}
                      style={[styles.adjBtn, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }]}
                    >
                      <ArrowDownLeft size={14} color={themeColors.textSecondary} />
                      <Text style={[styles.adjText, { color: themeColors.textPrimary }]}>{isCard ? '- Pay' : '- Spend'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Add Account Modal */}
      <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: themeColors.surface, borderTopColor: themeColors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>Add Account</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={{ gap: 12 }}>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Account name (e.g., HDFC Savings)"
                placeholderTextColor="#94a3b8"
                style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              />

              <View style={styles.chipWrap}>
                {ACCOUNT_TYPES.map((t) => (
                  <TouchableOpacity
                    key={t.id}
                    onPress={() => setType(t.id)}
                    style={[styles.chip, type === t.id && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, type === t.id && styles.chipTextActive]}>{t.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  value={balance}
                  onChangeText={setBalance}
                  keyboardType="numeric"
                  placeholder={`Balance (${symbol})`}
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
                <TextInput
                  value={last4}
                  onChangeText={(v) => setLast4(v.replace(/\D/g, '').slice(0, 4))}
                  keyboardType="numeric"
                  placeholder="Last 4 digits"
                  placeholderTextColor="#94a3b8"
                  style={[styles.input, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
                />
              </View>

              <TouchableOpacity disabled={saving} onPress={handleSave} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Account'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Quick Adjust Modal */}
      <Modal visible={!!adjustAcc} transparent animationType="fade" onRequestClose={() => setAdjustAcc(null)}>
        <View style={styles.centerBackdrop}>
          <View style={[styles.centerCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: themeColors.textPrimary }]}>
                {adjustMode === 'add' ? 'Add to' : 'Deduct from'} {adjustAcc?.name}
              </Text>
              <TouchableOpacity onPress={() => setAdjustAcc(null)}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={adjustAmount}
              onChangeText={setAdjustAmount}
              keyboardType="numeric"
              placeholder={`Amount (${symbol})`}
              placeholderTextColor="#94a3b8"
              style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
              autoFocus
            />
            <TouchableOpacity disabled={adjusting} onPress={handleAdjust} style={[styles.saveBtn, { marginTop: 12 }]}>
              <Text style={styles.saveBtnText}>{adjusting ? 'Updating...' : 'Update Balance'}</Text>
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
  addBtn: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  content: { padding: layout.screenPaddingHorizontal, gap: 14, paddingBottom: 40 },
  heroCard: { backgroundColor: '#072566', borderRadius: 20, padding: 18 },
  heroLabel: { fontSize: 10, fontWeight: '800', color: '#93c5fd', letterSpacing: 1 },
  heroAmount: { fontSize: 28, fontWeight: '900', color: '#ffffff', marginTop: 4 },
  heroRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.14)' },
  heroStatLabel: { fontSize: 11, color: '#bfdbfe', fontWeight: '600' },
  heroStatVal: { fontSize: 15, fontWeight: '800', marginTop: 2 },
  heroDivider: { width: 1, height: 28, backgroundColor: 'rgba(255,255,255,0.14)', marginHorizontal: 12 },
  emptyCard: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800' },
  emptySub: { fontSize: 12, color: '#94a3b8', textAlign: 'center', maxWidth: 250 },
  emptyBtn: { marginTop: 8, backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
  emptyBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  accCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  accTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  accName: { fontSize: 15, fontWeight: '800' },
  accMeta: { fontSize: 11, color: '#64748b', fontWeight: '600' },
  accBalance: { fontSize: 22, fontWeight: '900' },
  accActions: { flexDirection: 'row', gap: 10 },
  adjBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 10 },
  adjText: { fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, padding: 20, paddingBottom: 30 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  input: { height: 46, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, fontSize: 14, fontWeight: '600' },
  chipWrap: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, paddingVertical: 9, borderRadius: 10, backgroundColor: '#f1f5f9', alignItems: 'center' },
  chipActive: { backgroundColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: '#ffffff' },
  saveBtn: { height: 48, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  centerBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'center', padding: 20 },
  centerCard: { borderRadius: 20, borderWidth: 1, padding: 18 },
});

