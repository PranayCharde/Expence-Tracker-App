import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, Sparkles, Send, Bot } from 'lucide-react-native';
import { collection, query, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { buildFinancialContext, queryMobileAiAdvisor } from '../../services/aiAdvisorService';
import { colors } from '../../theme/colors';

const QUICK_PROMPTS = [
  'How can I save more?',
  'Analyze top spending',
  'Check budget alerts',
  'Safe daily spend?'
];

export default function AiAdvisorScreen({ navigation }) {
  const { user } = useAuth();
  const { symbol, themeColors, isDarkMode } = useSettings();

  const [transactions, setTransactions] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);

  const scrollRef = useRef(null);

  useEffect(() => {
    if (!user) return;
    const unsubTx = onSnapshot(query(collection(db, 'users', user.uid, 'transactions')), (snap) => {
      setTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    const unsubB = onSnapshot(query(collection(db, 'users', user.uid, 'budgets')), (snap) => {
      setBudgets(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    getDoc(doc(db, 'users', user.uid)).then((snap) => {
      if (snap.exists() && snap.data().physicalWallet) setWallet(snap.data().physicalWallet);
    });
    return () => {
      unsubTx();
      unsubB();
    };
  }, [user]);

  const financialContext = useMemo(
    () => buildFinancialContext(transactions, budgets, wallet, symbol),
    [transactions, budgets, wallet, symbol]
  );

  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          id: 'welcome',
          sender: 'ai',
          text: `Hello! I'm your SpendWise AI Advisor.\n\nFor ${financialContext.monthName}:\n• Income: ${symbol}${financialContext.totalIncome.toLocaleString('en-IN')}\n• Expenses: ${symbol}${financialContext.totalExpense.toLocaleString('en-IN')}\n• Safe daily spend: ${symbol}${financialContext.safeDailySpend}/day\n\nAsk me anything about your finances!`
        }
      ]);
    }
  }, [financialContext]);

  const sendMessage = async (textOverride = null) => {
    const q = (typeof textOverride === 'string' ? textOverride : input).trim();
    if (!q || typing) return;

    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, sender: 'user', text: q }]);
    setInput('');
    setTyping(true);

    try {
      const reply = await queryMobileAiAdvisor(q, financialContext);
      setMessages((prev) => [...prev, { id: `a_${Date.now()}`, sender: 'ai', text: reply }]);
    } catch {
      setMessages((prev) => [...prev, { id: `e_${Date.now()}`, sender: 'ai', text: 'Could not generate advice right now. Please try again.' }]);
    } finally {
      setTyping(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: themeColors.background }]}>
      <View style={[styles.header, { backgroundColor: '#059669' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <ChevronLeft size={22} color="#ffffff" />
        </TouchableOpacity>
        <View style={styles.botBadge}>
          <Bot size={18} color="#ffffff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>SpendWise AI Advisor</Text>
          <Text style={styles.headerSub}>Savings: {financialContext.savingsRate}% • Safe daily: {symbol}{financialContext.safeDailySpend}</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((m) => {
            const isUser = m.sender === 'user';
            return (
              <View
                key={m.id}
                style={[
                  styles.bubble,
                  isUser
                    ? styles.userBubble
                    : [styles.aiBubble, { backgroundColor: themeColors.surface, borderColor: themeColors.border }]
                ]}
              >
                <Text style={[styles.bubbleText, { color: isUser ? '#ffffff' : themeColors.textPrimary }]}>
                  {m.text}
                </Text>
              </View>
            );
          })}
          {typing && (
            <View style={[styles.aiBubble, styles.bubble, { backgroundColor: themeColors.surface, borderColor: themeColors.border, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
              <ActivityIndicator size="small" color="#10b981" />
              <Text style={{ fontSize: 12, color: themeColors.textSecondary, fontWeight: '600' }}>Analyzing your finances...</Text>
            </View>
          )}
        </ScrollView>

        {/* Quick Prompts */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.promptRow}
          style={{ maxHeight: 46 }}
        >
          {QUICK_PROMPTS.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => sendMessage(p)}
              style={[styles.promptChip, { backgroundColor: isDarkMode ? '#1e293b' : '#f1f5f9', borderColor: themeColors.border }]}
            >
              <Sparkles size={11} color="#10b981" />
              <Text style={[styles.promptText, { color: themeColors.textPrimary }]}>{p}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Composer */}
        <View style={[styles.composer, { backgroundColor: themeColors.surface, borderTopColor: themeColors.border }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask about savings, budgets, tips..."
            placeholderTextColor="#94a3b8"
            style={[styles.input, { backgroundColor: themeColors.surfaceSubtle, borderColor: themeColors.border, color: themeColors.textPrimary }]}
            onSubmitEditing={() => sendMessage()}
          />
          <TouchableOpacity
            disabled={!input.trim() || typing}
            onPress={() => sendMessage()}
            style={[styles.sendBtn, (!input.trim() || typing) && { opacity: 0.4 }]}
          >
            <Send size={16} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  backBtn: { padding: 4 },
  botBadge: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '800', color: '#ffffff' },
  headerSub: { fontSize: 11, color: '#d1fae5', fontWeight: '600' },
  chatContent: { padding: 16, gap: 10 },
  bubble: { maxWidth: '85%', padding: 13, borderRadius: 18 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#059669', borderBottomRightRadius: 4 },
  aiBubble: { alignSelf: 'flex-start', borderWidth: 1, borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 13, lineHeight: 19, fontWeight: '500' },
  promptRow: { paddingHorizontal: 14, gap: 8, alignItems: 'center' },
  promptChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12, borderWidth: 1 },
  promptText: { fontSize: 11, fontWeight: '700' },
  composer: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8, borderTopWidth: 1 },
  input: { flex: 1, height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 13, fontWeight: '500' },
  sendBtn: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center' },
});

