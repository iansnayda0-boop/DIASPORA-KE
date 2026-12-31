import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import * as messagingService from '../services/messagingService';
import type { MessagingPrivacyView } from '../types';
import '../../../styles/phase6.css';

const MESSAGE_ACCESS_OPTIONS = [
  ['ALL_ELIGIBLE', 'Eligible members'],
  ['VERIFIED_ONLY', 'Verified members only'],
  ['CONNECTIONS_ONLY', 'My connections only'],
  ['NOBODY', 'Nobody (existing conversations remain available)'],
] as const;

export default function MessagingPrivacySettingsPage() {
  const [settings, setSettings] = useState<MessagingPrivacyView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission));

  useEffect(() => {
    let active = true;
    messagingService
      .getMessagingPrivacy()
      .then((result) => {
        if (active) setSettings(result);
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'Privacy settings could not load.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await messagingService.updateMessagingPrivacy(
        settings.whoCanMessage,
        settings.showOnlineStatus,
        settings.showLastSeen,
        settings.enableReadReceipts,
        settings.allowAttachments,
        settings.allowMessageNotifications,
      );
      setSettings(updated);
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Privacy settings could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function enableBrowserNotifications() {
    if (typeof Notification === 'undefined') return;
    try {
      setBrowserPermission(await Notification.requestPermission());
    } catch {
      setBrowserPermission(Notification.permission);
    }
  }

  function update<K extends keyof MessagingPrivacyView>(
    key: K,
    value: MessagingPrivacyView[K],
  ) {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
  }

  return (
    <section className="messaging-settings">
      <header className="page-head">
        <div>
          <h1>Messaging privacy</h1>
          <p>Choose who may start a conversation and what information is shared.</p>
        </div>
      </header>

      {error && <Alert variant="error">{error}</Alert>}
      {saved && <Alert variant="success">Your messaging privacy settings were saved.</Alert>}
      {loading ? (
        <p role="status">Loading privacy settings…</p>
      ) : settings ? (
        <form className="card messaging-settings-form" onSubmit={save}>
          <label className="messaging-settings-field">
            <span>Who can start a new conversation?</span>
            <select
              className="input"
              value={settings.whoCanMessage}
              disabled={saving}
              onChange={(event) => {
                const option = MESSAGE_ACCESS_OPTIONS.find(
                  ([value]) => value === event.target.value,
                );
                if (option) update('whoCanMessage', option[0]);
              }}
            >
              {MESSAGE_ACCESS_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>

          <fieldset className="messaging-settings-group">
            <legend>Presence and read receipts</legend>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.showOnlineStatus}
                disabled={saving}
                onChange={(event) => update('showOnlineStatus', event.target.checked)}
              />
              <span>Share my online status with conversation participants</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.showLastSeen}
                disabled={saving}
                onChange={(event) => update('showLastSeen', event.target.checked)}
              />
              <span>Share when I was last seen</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.enableReadReceipts}
                disabled={saving}
                onChange={(event) => update('enableReadReceipts', event.target.checked)}
              />
              <span>Send read receipts</span>
            </label>
          </fieldset>

          <fieldset className="messaging-settings-group">
            <legend>Messages and notifications</legend>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.allowAttachments}
                disabled={saving}
                onChange={(event) => update('allowAttachments', event.target.checked)}
              />
              <span>Allow file attachments in new and existing conversations</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.allowMessageNotifications}
                disabled={saving}
                onChange={(event) => update('allowMessageNotifications', event.target.checked)}
              />
              <span>Receive in-app notifications for new messages</span>
            </label>
          </fieldset>

          <fieldset className="messaging-settings-group">
            <legend>Browser notifications</legend>
            <p className="phase6-muted">
              Browser notifications appear only when this tab is in the background and you allow
              them here. The in-app notification setting above must also be on.
            </p>
            {browserPermission === 'unsupported' ? (
              <p className="phase6-muted">This browser does not support notifications.</p>
            ) : browserPermission === 'granted' ? (
              <p className="msg-muted">Browser notifications are enabled.</p>
            ) : browserPermission === 'denied' ? (
              <p className="phase6-muted">
                Notifications are blocked in your browser settings. Allow them for this site to
                turn them on.
              </p>
            ) : (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void enableBrowserNotifications()}
              >
                <Bell size={16} aria-hidden="true" />
                Enable browser notifications
              </button>
            )}
          </fieldset>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save privacy settings'}
          </button>
        </form>
      ) : (
        <p>Privacy settings are unavailable.</p>
      )}
    </section>
  );
}
