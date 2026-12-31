import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import * as notificationService from '../services/notificationService';
import type {
  NotificationPreferences,
  NotificationPreferenceKey,
} from '../types/notification.types';
import '../styles/notifications.css';

const CHANNELS: { key: NotificationPreferenceKey; label: string; description: string }[] = [
  {
    key: 'inAppEnabled',
    label: 'In-app notifications',
    description: 'Show notifications in the bell and on the notifications page.',
  },
  {
    key: 'emailEnabled',
    label: 'Email notifications',
    description: 'Send an email to your account address for the categories you allow below.',
  },
];

const CATEGORIES: { key: NotificationPreferenceKey; label: string; description: string }[] = [
  { key: 'connections', label: 'Connections', description: 'Connection requests and accepted requests.' },
  { key: 'communities', label: 'Communities', description: 'Membership requests, decisions and community updates.' },
  { key: 'events', label: 'Events', description: 'New events, changes, cancellations and RSVP confirmations.' },
  { key: 'messages', label: 'Private messages', description: 'A notice when someone sends you a message.' },
  {
    key: 'statuses',
    label: 'Status activity',
    description: 'Reactions and private replies on your status updates. New status posts do not send a notice.',
  },
  { key: 'moderation', label: 'Moderation', description: 'Updates about reports you sent and actions that affect you.' },
  { key: 'system', label: 'System announcements', description: 'Important platform announcements.' },
];

export default function NotificationSettingsPage() {
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    notificationService
      .getNotificationPreferences(controller.signal)
      .then((result) => setPreferences(result))
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : 'Your notification settings could not be loaded.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const toggle = (key: NotificationPreferenceKey, value: boolean) => {
    setSaved(false);
    setPreferences((current) => (current ? { ...current, [key]: value } : current));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!preferences) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const patch: Partial<NotificationPreferences> = {
        inAppEnabled: preferences.inAppEnabled,
        emailEnabled: preferences.emailEnabled,
        connections: preferences.connections,
        communities: preferences.communities,
        events: preferences.events,
        messages: preferences.messages,
        statuses: preferences.statuses,
        moderation: preferences.moderation,
        system: preferences.system,
      };
      const updated = await notificationService.updateNotificationPreferences(patch);
      setPreferences(updated);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Your notification settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="notifications-page">
      <header className="page-heading">
        <div>
          <h1>Notification settings</h1>
          <p>Choose how Diaspora KE tells you about activity that matters to you.</p>
        </div>
        <Link to="/notifications" className="btn btn-secondary">
          Back to notifications
        </Link>
      </header>

      {loading ? (
        <p role="status">Loading your notification settings…</p>
      ) : !preferences ? (
        <Alert variant="error">
          <p>{error ?? 'Your notification settings could not be loaded.'}</p>
        </Alert>
      ) : (
        <form className="card form notification-settings-form" onSubmit={handleSubmit}>
          {saved ? (
            <Alert variant="success">
              <p>Your notification settings were saved.</p>
            </Alert>
          ) : null}
          {error ? (
            <Alert variant="error">
              <p>{error}</p>
            </Alert>
          ) : null}

          <fieldset className="notification-fieldset">
            <legend>Delivery</legend>
            {CHANNELS.map((item) => (
              <label key={item.key} className="checkbox-row" htmlFor={`pref-${item.key}`}>
                <input
                  id={`pref-${item.key}`}
                  type="checkbox"
                  checked={Boolean(preferences[item.key])}
                  onChange={(event) => toggle(item.key, event.target.checked)}
                />
                <span>
                  <strong>{item.label}</strong>
                  <span className="field-hint" style={{ display: 'block' }}>
                    {item.description}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <fieldset className="notification-fieldset">
            <legend>Categories</legend>
            {CATEGORIES.map((item) => (
              <label key={item.key} className="checkbox-row" htmlFor={`pref-${item.key}`}>
                <input
                  id={`pref-${item.key}`}
                  type="checkbox"
                  checked={Boolean(preferences[item.key])}
                  onChange={(event) => toggle(item.key, event.target.checked)}
                />
                <span>
                  <strong>{item.label}</strong>
                  <span className="field-hint" style={{ display: 'block' }}>
                    {item.description}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <p className="field-hint">
            In-app notifications appear in the bell and this page. Email notifications use the email delivery service when it is configured; browser push notifications are not available yet. Status activity notices never include private status text, media or reply text. Account safety notices, such as a change to your account status, are always sent and cannot be turned off. They never include private message content or moderation notes.
          </p>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <span className="spinner" aria-hidden="true" /> : null}
              {saving ? 'Saving…' : 'Save notification settings'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
