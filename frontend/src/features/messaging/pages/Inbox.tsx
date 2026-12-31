import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '../../../components/feedback/Alert';
import * as messagingService from '../services/messagingService';
import WelcomePanel from '../components/WelcomePanel';

export default function Inbox() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const recipientId = searchParams.get('recipient');
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const startAttempt = useRef<string | null>(null);

  useEffect(() => {
    if (!recipientId || startAttempt.current === recipientId) return;
    startAttempt.current = recipientId;
    let active = true;
    setStarting(true);
    messagingService
      .startConversation(recipientId)
      .then((conversation) => {
        if (active) {
          window.dispatchEvent(new CustomEvent('diaspora:messages-updated'));
          navigate(`/messages/${conversation.id}`, { replace: true });
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'The conversation could not be started.');
          navigate('/messages', { replace: true });
        }
      })
      .finally(() => {
        if (active) setStarting(false);
      });
    return () => {
      active = false;
    };
  }, [navigate, recipientId]);

  if (starting) {
    return (
      <div className="msg-panel-state">
        <p role="status">Starting conversation…</p>
      </div>
    );
  }

  return (
    <div className="msg-welcome-wrap">
      {error ? <Alert variant="error">{error}</Alert> : null}
      <WelcomePanel />
    </div>
  );
}
