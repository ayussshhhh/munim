// Example questions for the assistant's empty state. Pure data: no UI or storage imports.
export interface PromptGroup {
  id: string;
  label: string;
  icon: string; // an icon name from the app's icon set
  examples: string[];
}

export const ASSISTANT_PROMPT_GROUPS: PromptGroup[] = [
  {
    id: 'spending',
    label: 'Spending',
    icon: 'pie-chart',
    examples: [
      'Where did I spend the most this month?',
      'How much did I spend on food last week?',
      'What was my biggest expense this month?',
    ],
  },
  {
    id: 'budgets',
    label: 'Budgets',
    icon: 'target',
    examples: ['Am I on track with my budgets?', 'Which budget is closest to its limit?', 'How much is left in my budgets this month?'],
  },
  {
    id: 'people',
    label: 'People',
    icon: 'users',
    examples: ['Who owes me money?', 'How much do I owe my friends?', 'Who have I split the most with?'],
  },
  {
    id: 'upcoming',
    label: 'Upcoming',
    icon: 'calendar',
    examples: ["What's due in the next 2 weeks?", 'Which bills are overdue?', 'How much do I have planned for this month?'],
  },
  {
    id: 'networth',
    label: 'Net worth',
    icon: 'trending-up',
    examples: ["What's my net worth?", 'Which account has the most money?', 'How has my balance changed this month?'],
  },
  {
    id: 'income',
    label: 'Income',
    icon: 'arrow-down-left',
    examples: ['How much did I earn this month?', 'What is my savings rate this month?', 'Compare my income and spending this month.'],
  },
];
