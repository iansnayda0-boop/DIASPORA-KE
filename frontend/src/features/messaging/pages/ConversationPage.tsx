import { useParams } from 'react-router-dom';
import ConversationPanel from '../components/ConversationPanel';

export default function ConversationPage() {
  const { id = '' } = useParams();
  return <ConversationPanel key={id} conversationId={id} />;
}
