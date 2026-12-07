import React, { useState, useEffect, useMemo } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TextInput, 
  TouchableOpacity, 
  RefreshControl,
  ActivityIndicator,
  Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { 
  Search, 
  Filter, 
  Plus, 
  X, 
  Banknote, 
  Smartphone, 
  TrendingUp, 
  CreditCard,
  FileText,
  ChevronRight,
  Camera,
  Sparkles,
  Calendar,
  ArrowUpDown
} from 'lucide-react-native';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import Card from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import NewTransactionModal from '../../components/modals/NewTransactionModal';
import TransactionDetailModal from '../../components/modals/TransactionDetailModal';
import AutoLogReceiptModal from '../../components/modals/AutoLogReceiptModal';
import { colors } from '../../theme/colors';
import { spacing, radius, layout, typography } from '../../theme/spacing';
import { formatTransactionDate } from '../../utils/formatDate';

const TransactionsScreen = ({ navigation }) => {
  const { user } = useAuth();
  const { formatCurrency, themeColors, isDarkMode } = useSettings();

  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [methodFilter, setMethodFilter] = useState('all'); // 'all', 'sms', 'Cash', 'Online'
  const [typeFilter, setTypeFilter] = useState('all'); // 'all', 'income', 'expense'
  const [monthFilter, setMonthFilter] = useState(''); // '' = all months, or 'YYYY-MM'
  const [sortBy, setSortBy] = useState('date-desc'); // 'date-desc', 'date-asc', 'amount-desc', 'amount-asc'
  const [filterModalOpen, setFilterModalOpen] = useState(false);

  const activeFilterCount =
    (methodFilter !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (monthFilter ? 1 : 0);

  const resetAllFilters = () => {
    setMethodFilter('all');
    setTypeFilter('all');
    setMonthFilter('');
    setSortBy('date-desc');
    setSearchTerm('');
  };

  // Modals
  const [newTxModalOpen, setNewTxModalOpen] = useState(false);
  const [autoLogModalOpen, setAutoLogModalOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [editingTx, setEditingTx] = useState(null);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, 'users', user.uid, 'transactions'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list = snapshot.docs.map(doc => {
        const data = doc.data();
        let jsDate = new Date();
        if (data.date?.toDate) {
          jsDate = data.date.toDate();
        } else if (data.createdAt?.toDate) {
          jsDate = data.createdAt.toDate();
        } else if (data.date) {
          jsDate = new Date(data.date);
        }
        const monthKey = !isNaN(jsDate.getTime())
          ? `${jsDate.getFullYear()}-${String(jsDate.getMonth() + 1).padStart(2, '0')}`
          : '';

        return {
          id: doc.id,
          ...data,
          parsedDate: jsDate,
          monthKey,
          dateStr: formatTransactionDate(data.date || data.createdAt)
        };
      });

      setTransactions(list);
      setLoading(false);
    });

    return unsubscribe;
  }, [user]);

  const monthsList = useMemo(() => {
    const map = new Map();
    transactions.forEach(t => {
      if (!t.monthKey || !t.parsedDate || isNaN(t.parsedDate.getTime())) return;
      if (!map.has(t.monthKey)) {
        const label = t.parsedDate.toLocaleString('en-US', { month: 'short', year: 'numeric' });
        map.set(t.monthKey, label);
      }
    });
    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([value, label]) => ({ value, label }));
  }, [transactions]);

  const SORT_LABELS = {
    'date-desc': 'Newest',
    'date-asc': 'Oldest',
    'amount-desc': 'Highest',
    'amount-asc': 'Lowest',
  };

  const cycleSortBy = () => {
    const order = ['date-desc', 'date-asc', 'amount-desc', 'amount-asc'];
    const next = order[(order.indexOf(sortBy) + 1) % order.length];
    setSortBy(next);
  };

  // Filtered & sorted transactions
  const filteredList = useMemo(() => {
    return transactions.filter(t => {
      const matchMonth = monthFilter ? t.monthKey === monthFilter : true;

      const matchSearch = searchTerm 
        ? (t.description?.toLowerCase().includes(searchTerm.toLowerCase()) || 
           t.category?.toLowerCase().includes(searchTerm.toLowerCase()) ||
           t.bank?.toLowerCase().includes(searchTerm.toLowerCase()) ||
           t.smsReferenceId?.toLowerCase().includes(searchTerm.toLowerCase()))
        : true;

      const matchMethod = methodFilter === 'all' 
        ? true 
        : methodFilter === 'sms'
        ? (t.source === 'sms_auto_detected' || !!t.smsReferenceId || !!t.bank)
        : methodFilter === 'Cash' 
        ? t.paymentMethod === 'Cash' 
        : t.paymentMethod !== 'Cash';

      const matchType = typeFilter === 'all'
        ? true
        : typeFilter === 'income'
        ? t.amount > 0
        : t.amount < 0;

      return matchMonth && matchSearch && matchMethod && matchType;
    }).sort((a, b) => {
      if (sortBy === 'date-desc') return b.parsedDate - a.parsedDate;
      if (sortBy === 'date-asc') return a.parsedDate - b.parsedDate;
      if (sortBy === 'amount-desc') return Math.abs(b.amount) - Math.abs(a.amount);
      if (sortBy === 'amount-asc') return Math.abs(a.amount) - Math.abs(b.amount);
      return 0;
    });
  }, [transactions, monthFilter, searchTerm, methodFilter, typeFilter, sortBy]);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      {/* Search Header */}
      <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.searchBox, { flex: 1, backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border }]}>
            <Search size={16} color={themeColors.textMuted} style={{ marginRight: 8 }} />
            <TextInput
              value={searchTerm}
              onChangeText={setSearchTerm}
              placeholder="Search expenses, coffee, rent, auto..."
              placeholderTextColor={themeColors.textMuted}
              style={[styles.searchInput, { color: themeColors.textPrimary }]}
            />
            {searchTerm ? (
              <TouchableOpacity onPress={() => setSearchTerm('')}>
                <X size={16} color={themeColors.textMuted} />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={() => setAutoLogModalOpen(true)}
            style={styles.autoLogHeaderBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Camera size={14} color="#ffffff" />
            <Text style={styles.autoLogHeaderBtnText}>Scan</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => navigation.navigate('SmsLog')}
            style={[styles.smsHeaderBtn, { borderColor: colors.primary, backgroundColor: isDarkMode ? '#1e293b' : '#ecfdf5' }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Smartphone size={15} color={colors.primary} />
            <Text style={[styles.smsHeaderBtnText, { color: colors.primary }]}>SMS Log</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Clean Single-Row Filter & Sort Bar */}
      <View style={styles.filtersBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPillsScroll}>
          <TouchableOpacity
            onPress={() => setFilterModalOpen(true)}
            style={[
              styles.filterPill,
              monthFilter ? styles.filterPillActive : { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }
            ]}
          >
            <Calendar size={13} color={monthFilter ? '#ffffff' : themeColors.textSecondary} style={{ marginRight: 5 }} />
            <Text style={[styles.filterPillText, monthFilter && styles.filterPillTextActive]}>
              {monthFilter ? (monthsList.find(m => m.value === monthFilter)?.label || monthFilter) : 'All Months'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={cycleSortBy}
            style={[styles.filterPill, { backgroundColor: isDarkMode ? '#1e293b' : '#e0f2fe' }]}
          >
            <ArrowUpDown size={13} color={colors.primary} style={{ marginRight: 5 }} />
            <Text style={[styles.filterPillText, { color: colors.primary }]}>
              {SORT_LABELS[sortBy]}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setFilterModalOpen(true)}
            style={[
              styles.filterPill,
              activeFilterCount > 0 ? styles.filterPillActive : { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9' }
            ]}
          >
            <Filter size={13} color={activeFilterCount > 0 ? '#ffffff' : themeColors.textSecondary} style={{ marginRight: 5 }} />
            <Text style={[styles.filterPillText, activeFilterCount > 0 && styles.filterPillTextActive]}>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </TouchableOpacity>

          {(activeFilterCount > 0 || sortBy !== 'date-desc' || searchTerm) && (
            <TouchableOpacity
              onPress={resetAllFilters}
              style={[styles.filterPill, { backgroundColor: isDarkMode ? '#3f1d1d' : '#fee2e2' }]}
            >
              <X size={13} color={colors.danger} style={{ marginRight: 4 }} />
              <Text style={[styles.filterPillText, { color: colors.danger }]}>Reset</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      {/* Transactions List */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => setRefreshing(false)} colors={[colors.primary]} />}
      >
        {methodFilter === 'sms' && (
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => navigation.navigate('SmsLog')}
            style={[styles.smsBanner, { backgroundColor: isDarkMode ? '#1e293b' : '#eff6ff', borderColor: '#bfdbfe' }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={styles.smsBannerIcon}>
                <Smartphone size={18} color="#2563eb" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.smsBannerTitle, { color: themeColors.textPrimary }]}>
                  SMS Auto-Detected Transactions
                </Text>
                <Text style={styles.smsBannerSubtitle}>
                  Tap to open full dedicated SMS Log with bank analytics
                </Text>
              </View>
            </View>
            <ChevronRight size={16} color="#2563eb" />
          </TouchableOpacity>
        )}

        <Text style={[styles.countHeader, { color: themeColors.textSecondary }]}>
          Showing {filteredList.length} transactions
        </Text>

        {loading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : filteredList.length === 0 ? (
          <Card style={styles.emptyBox}>
            <Banknote size={36} color={colors.primary} />
            <Text style={[styles.emptyTitle, { color: themeColors.textPrimary }]}>No transactions found</Text>
            <Text style={styles.emptySubtitle}>Try adjusting your search query or filters.</Text>
          </Card>
        ) : (
          <View style={styles.txList}>
            {filteredList.map(tx => {
              const isIncome = tx.amount > 0;
              const isCash = tx.paymentMethod === 'Cash';

              return (
                <TouchableOpacity
                  key={tx.id}
                  activeOpacity={0.7}
                  onPress={() => setSelectedTx(tx)}
                  style={[styles.txCard, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]}
                >
                  <View style={styles.txLeft}>
                    <View style={[
                      styles.txIconBox,
                      { backgroundColor: isCash ? colors.primaryMuted : isIncome ? '#f0fdf4' : '#f8fafc' }
                    ]}>
                      {isCash ? (
                        <Banknote size={18} color={colors.primaryDark} />
                      ) : isIncome ? (
                        <TrendingUp size={18} color={colors.success} />
                      ) : (
                        <CreditCard size={18} color="#64748b" />
                      )}
                    </View>

                    <View style={styles.txContent}>
                      <Text style={[styles.txTitle, { color: themeColors.textPrimary }]} numberOfLines={1}>
                        {tx.description || tx.category}
                      </Text>
                      <View style={styles.txMetaRow}>
                        <Text style={styles.txDate}>{tx.dateStr}</Text>
                        <Badge text={tx.category || 'Other'} variant={isIncome ? 'success' : 'default'} />
                        {isCash ? (
                          <Badge text="Cash" variant="cash" />
                        ) : (
                          <Badge text={tx.paymentMethod || 'Online'} variant="online" />
                        )}
                        {tx.receiptUrl && (
                          <FileText size={12} color={colors.primary} />
                        )}
                      </View>
                      {tx.notesSummary && (
                        <Text style={styles.notesTag} numberOfLines={1}>
                          Paid: {tx.notesSummary}
                        </Text>
                      )}
                    </View>
                  </View>

                  <View style={styles.txRight}>
                    <Text style={[
                      styles.txAmount,
                      { color: isIncome ? colors.success : colors.danger }
                    ]}>
                      {formatCurrency(tx.amount, { showSign: true })}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Floating Action Button */}
      <TouchableOpacity 
        activeOpacity={0.85}
        onPress={() => setNewTxModalOpen(true)}
        style={styles.fab}
      >
        <Plus size={24} color="#ffffff" />
      </TouchableOpacity>

      {/* Modals */}
      <Modal
        visible={filterModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setFilterModalOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={() => setFilterModalOpen(false)}
          />
          <View style={[styles.sheetContainer, { backgroundColor: themeColors.surface, borderTopColor: themeColors.border }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: themeColors.textPrimary }]}>Filter & Sort</Text>
              <TouchableOpacity onPress={() => setFilterModalOpen(false)} style={styles.sheetCloseBtn}>
                <X size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetBody}>
              {/* Month */}
              <Text style={[styles.sheetSectionLabel, { color: themeColors.textSecondary }]}>MONTH</Text>
              <View style={styles.sheetChipWrap}>
                <TouchableOpacity
                  onPress={() => setMonthFilter('')}
                  style={[styles.sheetChip, monthFilter === '' && styles.sheetChipActive]}
                >
                  <Text style={[styles.sheetChipText, monthFilter === '' && styles.sheetChipTextActive]}>All Months</Text>
                </TouchableOpacity>
                {monthsList.map(m => (
                  <TouchableOpacity
                    key={m.value}
                    onPress={() => setMonthFilter(m.value)}
                    style={[styles.sheetChip, monthFilter === m.value && styles.sheetChipActive]}
                  >
                    <Text style={[styles.sheetChipText, monthFilter === m.value && styles.sheetChipTextActive]}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Sort By */}
              <Text style={[styles.sheetSectionLabel, { color: themeColors.textSecondary }]}>SORT BY</Text>
              <View style={styles.sheetChipWrap}>
                {[
                  { id: 'date-desc', label: 'Newest First' },
                  { id: 'date-asc', label: 'Oldest First' },
                  { id: 'amount-desc', label: 'Highest Amount' },
                  { id: 'amount-asc', label: 'Lowest Amount' },
                ].map(opt => (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setSortBy(opt.id)}
                    style={[styles.sheetChip, sortBy === opt.id && styles.sheetChipActive]}
                  >
                    <Text style={[styles.sheetChipText, sortBy === opt.id && styles.sheetChipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Type */}
              <Text style={[styles.sheetSectionLabel, { color: themeColors.textSecondary }]}>TYPE</Text>
              <View style={styles.sheetChipWrap}>
                {[
                  { id: 'all', label: 'All Types' },
                  { id: 'expense', label: 'Expenses' },
                  { id: 'income', label: 'Income' },
                ].map(opt => (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setTypeFilter(opt.id)}
                    style={[styles.sheetChip, typeFilter === opt.id && styles.sheetChipActive]}
                  >
                    <Text style={[styles.sheetChipText, typeFilter === opt.id && styles.sheetChipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Payment Method */}
              <Text style={[styles.sheetSectionLabel, { color: themeColors.textSecondary }]}>PAYMENT METHOD</Text>
              <View style={styles.sheetChipWrap}>
                {[
                  { id: 'all', label: 'All Methods' },
                  { id: 'Online', label: 'Online / UPI' },
                  { id: 'Cash', label: 'Cash Only' },
                  { id: 'sms', label: 'SMS Detected' },
                ].map(opt => (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setMethodFilter(opt.id)}
                    style={[styles.sheetChip, methodFilter === opt.id && styles.sheetChipActive]}
                  >
                    <Text style={[styles.sheetChipText, methodFilter === opt.id && styles.sheetChipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            <View style={[styles.sheetFooter, { borderTopColor: themeColors.border }]}>
              <TouchableOpacity
                onPress={() => {
                  resetAllFilters();
                  setFilterModalOpen(false);
                }}
                style={[styles.sheetResetBtn, { borderColor: themeColors.border }]}
              >
                <Text style={[styles.sheetResetText, { color: themeColors.textPrimary }]}>Reset</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setFilterModalOpen(false)}
                style={styles.sheetApplyBtn}
              >
                <Text style={styles.sheetApplyText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <AutoLogReceiptModal
        visible={autoLogModalOpen}
        onClose={() => setAutoLogModalOpen(false)}
      />

      <NewTransactionModal
        visible={newTxModalOpen}
        onClose={() => {
          setNewTxModalOpen(false);
          setEditingTx(null);
        }}
        initialTransaction={editingTx}
      />

      <TransactionDetailModal
        visible={!!selectedTx}
        onClose={() => setSelectedTx(null)}
        transaction={selectedTx}
        onEdit={(tx) => {
          setSelectedTx(null);
          setEditingTx(tx);
          setNewTxModalOpen(true);
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  autoLogHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#10b981',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 2,
  },
  autoLogHeaderBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ffffff',
  },
  smsHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  smsHeaderBtnText: {
    fontSize: 12,
    fontWeight: '800',
  },
  smsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  smsBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(37, 99, 235, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smsBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  smsBannerSubtitle: {
    fontSize: 11,
    color: '#64748b',
    fontWeight: '600',
    marginTop: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  filtersBar: {
    paddingVertical: 10,
    backgroundColor: 'transparent',
  },
  filterPillsScroll: {
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 8,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
  },
  filterPillActive: {
    backgroundColor: colors.primary,
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
  },
  filterPillTextActive: {
    color: '#ffffff',
    fontWeight: '900',
  },
  divider: {
    width: 1,
    height: 20,
    backgroundColor: '#e2e8f0',
    marginHorizontal: 4,
  },
  typePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
  },
  typePillActive: {
    backgroundColor: '#0f172a',
  },
  typePillExpenseActive: {
    backgroundColor: colors.danger,
  },
  typePillIncomeActive: {
    backgroundColor: colors.success,
  },
  typePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748b',
  },
  typePillTextActive: {
    color: '#ffffff',
    fontWeight: '900',
  },
  listContent: {
    paddingHorizontal: layout.screenPaddingHorizontal,
    paddingTop: spacing.xs,
    paddingBottom: layout.scrollBottomInset + 30,
    gap: spacing.md,
  },
  countHeader: {
    fontSize: typography.fontSizes.sub,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  txList: {
    gap: spacing.sm,
  },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
    minHeight: 72,
  },
  txLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
    marginRight: spacing.sm,
  },
  txIconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  txContent: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  txTitle: {
    fontSize: typography.fontSizes.body,
    fontWeight: '800',
  },
  txMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  txDate: {
    fontSize: typography.fontSizes.caption,
    color: '#64748b',
    fontWeight: '700',
  },
  notesTag: {
    fontSize: typography.fontSizes.micro,
    fontWeight: '800',
    color: '#065f46',
    backgroundColor: '#d1fae5',
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
    marginTop: spacing.xs,
    maxWidth: '90%',
  },
  txRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 0,
    minWidth: 84,
    paddingLeft: spacing.xs,
  },
  txAmount: {
    fontSize: typography.fontSizes.bodyLg,
    fontWeight: '900',
    textAlign: 'right',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 8,
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#94a3b8',
  },
  fab: {
    position: 'absolute',
    bottom: layout.fabBottomOffset,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    maxHeight: '80%',
    paddingBottom: 20,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  sheetCloseBtn: {
    padding: 4,
  },
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  sheetSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 14,
    marginBottom: 8,
  },
  sheetChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sheetChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#f1f5f9',
  },
  sheetChipActive: {
    backgroundColor: colors.primary,
  },
  sheetChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  sheetChipTextActive: {
    color: '#ffffff',
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  sheetResetBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetResetText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sheetApplyBtn: {
    flex: 2,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetApplyText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#ffffff',
  },
});

export default TransactionsScreen;

