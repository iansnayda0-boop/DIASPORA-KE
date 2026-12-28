import { apiRequest } from '../../../services/api';
import {
  CONNECTION_PAGE_SIZE,
  SUGGESTION_PAGE_SIZE,
  type ConnectionPage,
  type ConnectionStatus,
  type ConnectionStatusView,
  type SuggestionPage,
} from '../types';

export function listConnections(
  query: { box?: 'all' | 'received' | 'sent'; status?: ConnectionStatus; q?: string; page?: number },
  signal?: AbortSignal,
): Promise<ConnectionPage> {
  const params = new URLSearchParams();
  if (query.box) params.set('box', query.box);
  if (query.status) params.set('status', query.status);
  if (query.q) params.set('q', query.q);
  params.set('page', String(query.page ?? 1));
  params.set('limit', String(CONNECTION_PAGE_SIZE));
  return apiRequest<ConnectionPage>(`/connections?${params.toString()}`, { auth: true, signal });
}

export function listReceived(
  options: { q?: string; page?: number } = {},
  signal?: AbortSignal,
): Promise<ConnectionPage> {
  const params = new URLSearchParams();
  if (options.q) params.set('q', options.q);
  params.set('page', String(options.page ?? 1));
  params.set('limit', String(CONNECTION_PAGE_SIZE));
  return apiRequest<ConnectionPage>(`/connections/requests/received?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function listSent(
  options: { q?: string; page?: number } = {},
  signal?: AbortSignal,
): Promise<ConnectionPage> {
  const params = new URLSearchParams();
  if (options.q) params.set('q', options.q);
  params.set('page', String(options.page ?? 1));
  params.set('limit', String(CONNECTION_PAGE_SIZE));
  return apiRequest<ConnectionPage>(`/connections/requests/sent?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function listSuggestions(page = 1, signal?: AbortSignal): Promise<SuggestionPage> {
  const params = new URLSearchParams();
  params.set('page', String(page));
  params.set('limit', String(SUGGESTION_PAGE_SIZE));
  return apiRequest<SuggestionPage>(`/connections/suggestions?${params.toString()}`, {
    auth: true,
    signal,
  });
}

export function sendRequest(recipientId: string): Promise<{ requestId: string; status: ConnectionStatus }> {
  return apiRequest('/connections/requests', { method: 'POST', body: { recipientId }, auth: true });
}

export function acceptRequest(requestId: string): Promise<{ requestId: string; status: ConnectionStatus }> {
  return apiRequest(`/connections/requests/${requestId}/accept`, { method: 'PATCH', auth: true });
}

export function rejectRequest(requestId: string): Promise<{ requestId: string; status: ConnectionStatus }> {
  return apiRequest(`/connections/requests/${requestId}/reject`, { method: 'PATCH', auth: true });
}

export function cancelRequest(requestId: string): Promise<{ requestId: string; status: ConnectionStatus }> {
  return apiRequest(`/connections/requests/${requestId}`, { method: 'DELETE', auth: true });
}

export function removeConnection(requestId: string): Promise<{ requestId: string; status: ConnectionStatus }> {
  return apiRequest(`/connections/${requestId}`, { method: 'DELETE', auth: true });
}

export function connectionStatus(userId: string, signal?: AbortSignal): Promise<ConnectionStatusView> {
  return apiRequest<ConnectionStatusView>(`/connections/status/${userId}`, { auth: true, signal });
}
