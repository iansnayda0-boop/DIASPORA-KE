import { Outlet, useLocation } from 'react-router-dom';
import { MessagingProvider } from '../context/MessagingContext';
import MessagingRail from '../components/MessagingRail';
import ConversationSidebar from '../components/ConversationSidebar';
import NewConversationDialog from '../components/NewConversationDialog';
import '../../../styles/messaging.css';

/** Three-part messaging workspace: navigation rail, conversation list, chat panel. */
export default function MessagesLayout() {
  const { pathname } = useLocation();
  const hasConversation = /^\/messages\/[^/]+$/.test(pathname);

  return (
    <MessagingProvider>
      <div className={`msg-app${hasConversation ? ' msg-app--conversation' : ''}`}>
        <MessagingRail />
        <ConversationSidebar />
        <div className="msg-main">
          <Outlet />
        </div>
      </div>
      <NewConversationDialog />
    </MessagingProvider>
  );
}
