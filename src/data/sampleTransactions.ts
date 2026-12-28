import { Ionicons } from '@expo/vector-icons';

// Sample data for design only. It is replaced by the data layer.
export type IconName = keyof typeof Ionicons.glyphMap;

export type SampleTransaction = {
  id: string;
  title: string;
  subtitle: string;
  amount: number; // negative = money out, positive = money in
  icon: IconName;
  day: 'Today' | 'Yesterday';
};

export const sampleTransactions: SampleTransaction[] = [
  { id: '1', title: 'Figma', subtitle: 'Subscription · Today', amount: -15, icon: 'logo-figma', day: 'Today' },
  { id: '2', title: 'Aster Market', subtitle: 'Groceries · Today', amount: -15, icon: 'cart-outline', day: 'Today' },
  { id: '3', title: 'Northline Coffee', subtitle: 'Coffee · Today', amount: -15, icon: 'cafe-outline', day: 'Today' },
  { id: '4', title: 'Sent to Jamie', subtitle: 'Transfer · Yesterday', amount: -125, icon: 'arrow-forward-outline', day: 'Yesterday' },
  { id: '5', title: 'Salary', subtitle: 'Income · Yesterday', amount: 2400, icon: 'card-outline', day: 'Yesterday' },
];
