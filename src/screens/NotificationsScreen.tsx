import React from 'react';
import { EmptyState, Overlay } from '../components/ui';

// Placeholder until reminders exist. Nothing is sent from this version.
export function NotificationsScreen({ onClose }: { onClose: () => void }) {
  return (
    <Overlay title="Notifications" onClose={onClose}>
      <EmptyState
        title="No notifications yet"
        body="Reminders about splits and payments will show up here once they are available."
      />
    </Overlay>
  );
}
