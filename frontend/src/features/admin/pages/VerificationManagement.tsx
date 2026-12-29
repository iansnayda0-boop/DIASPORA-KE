import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Search, UserRound } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import * as adminService from '../services/adminService';
import type { UserDirectoryItem, UserDirectoryPage } from '../types';
import '../../../styles/admin.css';

const EMPTY: UserDirectoryPage = {
  items: [],
  pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
};

type VerificationFilter = 'member' | 'verified_member';

export default function VerificationManagement() {
  const { me } = useAuth();
  const canVerify = me?.user.permissions.includes('users.verify') ?? false;

  const [directory, setDirectory] = useState<UserDirectoryPage>(EMPTY);
  const [filter, setFilter] = useState<VerificationFilter>('member');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await adminService.listUsers({
        q: search.trim() || undefined,
        role: filter,
        sort: 'name_asc',
        page,
        limit: 20,
      });
      setDirectory(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load members.');
    } finally {
      setLoading(false);
    }
  }, [filter, page, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function changeVerification(item: UserDirectoryItem) {
    const granting = item.roleSlug !== 'verified_member';
    const reason = window.prompt(
      granting
        ? `Reason to verify ${item.email ?? 'this member'}:`
        : `Reason to remove verification from ${item.email ?? 'this member'}:`,
    );
    if (!reason || reason.trim().length < 3) {
      if (reason !== null) setError('A reason of at least 3 characters is required.');
      return;
    }
    setSavingUserId(item.userId);
    setError(null);
    setNotice(null);
    try {
      await adminService.assignRole(item.userId, granting ? 'verified_member' : 'member', reason.trim());
      setNotice(
        granting
          ? `${item.email ?? 'The member'} is now a verified member.`
          : `Verification removed from ${item.email ?? 'the member'}.`,
      );
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The verification change failed.');
    } finally {
      setSavingUserId(null);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>Verification management</h1>
          <p>
            Verification is separate from administration. Verifying a member never grants an
            administrative role.
          </p>
        </div>
      </div>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="success">
          <p>{notice}</p>
        </Alert>
      ) : null}

      <section className="card admin-panel" aria-labelledby="verification-heading">
        <div className="admin-panel-heading">
          <div>
            <h2 id="verification-heading">
              <BadgeCheck size={20} aria-hidden="true" /> Member verification
            </h2>
            <p>{directory.pagination.total} accounts in this view</p>
          </div>
        </div>

        <div className="admin-filters">
          <label>
            <span>Search members</span>
            <span className="admin-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Name, username or email"
              />
            </span>
          </label>
          <label>
            <span>View</span>
            <select
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value as VerificationFilter);
                setPage(1);
              }}
            >
              <option value="member">Unverified members</option>
              <option value="verified_member">Verified members</option>
            </select>
          </label>
        </div>

        {loading ? (
          <LoadingScreen message="Loading members…" />
        ) : directory.items.length === 0 ? (
          <div className="empty-state">
            <p>No accounts in this view.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Registered</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {directory.items.map((item) => {
                  const verified = item.roleSlug === 'verified_member';
                  const eligibleRole = item.roleSlug === 'member' || item.roleSlug === 'verified_member';
                  return (
                    <tr key={item.userId}>
                      <td>
                        <div className="admin-user-cell">
                          {item.avatarUrl ? (
                            <img className="admin-avatar" src={item.avatarUrl} alt="" />
                          ) : (
                            <span className="admin-avatar admin-avatar-placeholder" aria-hidden="true">
                              <UserRound size={18} />
                            </span>
                          )}
                          <span>
                            <strong>{item.fullName ?? item.username ?? 'Unnamed member'}</strong>
                            <small>{item.email ?? 'No email'}</small>
                          </span>
                        </div>
                      </td>
                      <td>{new Date(item.registeredAt).toLocaleDateString()}</td>
                      <td>
                        <span className={item.emailVerified ? 'admin-verified' : 'admin-unverified'}>
                          {item.emailVerified ? 'Verified' : 'Not verified'}
                        </span>
                      </td>
                      <td>
                        <span className="admin-badge">{item.roleName ?? item.roleSlug ?? 'Unassigned'}</span>
                      </td>
                      <td>
                        {canVerify ? (
                          <button
                            type="button"
                            className={verified ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm'}
                            disabled={
                              savingUserId === item.userId ||
                              (!verified && !item.emailVerified) ||
                              !eligibleRole
                            }
                            title={
                              !eligibleRole
                                ? 'Change the account role to Member first'
                                : !verified && !item.emailVerified
                                  ? 'The email address is not verified'
                                  : undefined
                            }
                            onClick={() => void changeVerification(item)}
                          >
                            {savingUserId === item.userId
                              ? 'Saving…'
                              : verified
                                ? 'Remove verification'
                                : 'Grant verification'}
                          </button>
                        ) : (
                          <span className="admin-unverified">Read only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="admin-pagination">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || page <= 1}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </button>
          <span>
            Page {page}
            {directory.pagination.totalPages ? ` of ${directory.pagination.totalPages}` : ''}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || page >= directory.pagination.totalPages}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </button>
        </div>
      </section>
    </div>
  );
}
