import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Search, UserRound } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import * as adminService from '../services/adminService';
import type {
  AdminUserDetail,
  DirectoryQuery,
  RoleHistoryItem,
  RoleView,
  UserDirectoryItem,
  UserDirectoryPage,
} from '../types';
import '../../../styles/admin.css';

const EMPTY_PAGE: UserDirectoryPage = {
  items: [],
  pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
};

function mayAssign(role: RoleView, permissions: string[]): boolean {
  const requiredPermission: Record<string, string> = {
    member: 'roles.assign',
    verified_member: 'users.verify',
    moderator: 'roles.assign_moderator',
    admin: 'roles.assign_admin',
    super_admin: 'roles.assign_super_admin',
  };
  if (role.slug === 'restricted') return false;
  return permissions.includes(requiredPermission[role.slug] ?? 'roles.assign_custom');
}

function displayDate(value: string | null): string {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleDateString();
}

function displayDateTime(value: string | null): string {
  if (!value) return 'Never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

export default function UserRoleManagement() {
  const { me } = useAuth();
  const permissions = me?.user.permissions ?? [];
  const can = (permission: string) => permissions.includes(permission);

  const [directory, setDirectory] = useState<UserDirectoryPage>(EMPTY_PAGE);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [query, setQuery] = useState<DirectoryQuery>({
    sort: 'newest',
    page: 1,
    limit: 20,
  });
  const [selectedUser, setSelectedUser] = useState<UserDirectoryItem | null>(null);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [roleHistory, setRoleHistory] = useState<RoleHistoryItem[]>([]);
  const [assignmentRoleSlug, setAssignmentRoleSlug] = useState('');
  const [assignmentExpiresAt, setAssignmentExpiresAt] = useState('');
  const [roleReason, setRoleReason] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [verifyReason, setVerifyReason] = useState('');
  const [deactivateReason, setDeactivateReason] = useState('');
  const [profileForm, setProfileForm] = useState({
    fullName: '',
    username: '',
    country: '',
    city: '',
    bio: '',
    occupation: '',
  });
  const [search, setSearch] = useState('');
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    setError(null);
    try {
      const result = await adminService.listUsers(query);
      setDirectory(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load the user directory.');
    } finally {
      setDirectoryLoading(false);
    }
  }, [query]);

  const loadRoles = useCallback(async () => {
    if (!can('roles.view')) return;
    try {
      const result = await adminService.listRoles();
      setRoles(result.roles.filter((role) => role.isActive || role.slug === 'member'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load role definitions.');
    }
  }, [permissions]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDirectory();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [loadDirectory]);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const loadRoleHistory = useCallback(
    async (userId: string) => {
      if (!can('roles.view')) return;
      try {
        setRoleHistory(await adminService.getRoleHistory(userId));
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Could not load role history.');
      }
    },
    [permissions],
  );

  async function refreshSelected(userId: string) {
    try {
      const loaded = await adminService.getUserDetail(userId);
      setDetail(loaded);
      setSelectedUser(loaded);
      setProfileForm({
        fullName: loaded.fullName ?? '',
        username: loaded.username ?? '',
        country: loaded.country ?? '',
        city: loaded.city ?? '',
        bio: loaded.bio ?? '',
        occupation: loaded.occupation ?? '',
      });
    } catch {
      // The list reload below still shows the latest summary row.
    }
    await loadRoleHistory(userId);
  }

  async function openUser(user: UserDirectoryItem) {
    setSelectedUser(user);
    setDetail(null);
    setDetailLoading(true);
    setAssignmentRoleSlug(user.roleSlug ?? 'member');
    setAssignmentExpiresAt('');
    setRoleReason('');
    setStatusReason('');
    setVerifyReason('');
    setDeactivateReason('');
    setProfileForm({
      fullName: user.fullName ?? '',
      username: user.username ?? '',
      country: user.country ?? '',
      city: user.city ?? '',
      bio: user.bio ?? '',
      occupation: user.occupation ?? '',
    });
    setRoleHistory([]);
    setError(null);
    setNotice(null);
    try {
      const loaded = await adminService.getUserDetail(user.userId);
      setDetail(loaded);
      setSelectedUser(loaded);
      setProfileForm({
        fullName: loaded.fullName ?? '',
        username: loaded.username ?? '',
        country: loaded.country ?? '',
        city: loaded.city ?? '',
        bio: loaded.bio ?? '',
        occupation: loaded.occupation ?? '',
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load user details.');
    } finally {
      setDetailLoading(false);
    }
    await loadRoleHistory(user.userId);
  }

  async function handleRoleAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedUser || !assignmentRoleSlug || assignmentRoleSlug === selectedUser.roleSlug) return;
    const role = roles.find((item) => item.slug === assignmentRoleSlug);
    if (!role || !mayAssign(role, permissions)) return;
    if (!window.confirm(`Change ${selectedUser.email ?? 'this user'} to ${role.displayName}?`)) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.assignRole(
        selectedUser.userId,
        role.slug,
        roleReason,
        assignmentExpiresAt ? new Date(assignmentExpiresAt).toISOString() : undefined,
      );
      setNotice(`Role updated for ${selectedUser.email ?? 'the selected user'}.`);
      setRoleReason('');
      setAssignmentExpiresAt('');
      await Promise.all([refreshSelected(selectedUser.userId), loadDirectory()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The role could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAccountStatus() {
    if (!selectedUser) return;
    const nextStatus = selectedUser.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    const question =
      nextStatus === 'SUSPENDED'
        ? `Suspend ${selectedUser.email ?? 'this account'}? Existing account restrictions will block access.`
        : `Reactivate ${selectedUser.email ?? 'this account'}?`;
    if (!window.confirm(question)) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.setAccountStatus(
        selectedUser.userId,
        nextStatus,
        nextStatus === 'SUSPENDED' ? statusReason : undefined,
      );
      setNotice(
        nextStatus === 'SUSPENDED'
          ? 'Account suspended. Sign-in is blocked.'
          : 'Account reactivated.',
      );
      setStatusReason('');
      await Promise.all([refreshSelected(selectedUser.userId), loadDirectory()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The account status could not be changed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedUser) return;
    const granting = selectedUser.roleSlug !== 'verified_member';
    const nextRole = granting ? 'verified_member' : 'member';
    const actionLabel = granting ? 'Grant verification to' : 'Remove verification from';
    if (!window.confirm(`${actionLabel} ${selectedUser.email ?? 'this member'}?`)) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.assignRole(selectedUser.userId, nextRole, verifyReason);
      setNotice(
        granting
          ? `${selectedUser.email ?? 'The member'} is now a verified member.`
          : `Verification removed from ${selectedUser.email ?? 'the member'}.`,
      );
      setVerifyReason('');
      await Promise.all([refreshSelected(selectedUser.userId), loadDirectory()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The verification change failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate() {
    if (!selectedUser) return;
    const label = selectedUser.email ?? selectedUser.username ?? selectedUser.userId;
    const question =
      `Deactivate the account for ${label}?\n\n` +
      'This is a soft delete. All records and audit history are kept, sign-in is blocked, ' +
      'and the profile is hidden from discovery and other members.';
    if (!window.confirm(question)) return;

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.deactivateUser(selectedUser.userId, deactivateReason);
      setNotice(`Account ${label} was deactivated.`);
      setDeactivateReason('');
      await Promise.all([refreshSelected(selectedUser.userId), loadDirectory()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The account could not be deactivated.');
    } finally {
      setSaving(false);
    }
  }

  async function handleProfileUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedUser) return;
    if (!window.confirm(`Save profile changes for ${selectedUser.email ?? 'this user'}?`)) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.updateProfile(selectedUser.userId, {
        fullName: profileForm.fullName.trim() || null,
        username: profileForm.username.trim().toLowerCase() || null,
        country: profileForm.country.trim() || null,
        city: profileForm.city.trim() || null,
        bio: profileForm.bio.trim() || null,
        occupation: profileForm.occupation.trim() || null,
      });
      setNotice('Profile fields updated. Privacy settings and avatar were not changed.');
      await Promise.all([refreshSelected(selectedUser.userId), loadDirectory()]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The profile could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  const visibleRoles = roles.filter(
    (role) => role.slug !== 'restricted' && (role.isActive || role.slug === selectedUser?.roleSlug),
  );

  const verificationEligible =
    selectedUser?.roleSlug === 'member' || selectedUser?.roleSlug === 'verified_member';
  const isSelf = selectedUser?.userId === me?.user.id;
  const isProtectedSuperAdmin = selectedUser?.roleSlug === 'super_admin';

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>User management</h1>
          <p>Review member accounts, verify members, assign access, and manage account status.</p>
        </div>
        {can('roles.view') ? (
          <Link to="/admin/roles" className="btn btn-secondary">
            Role management
          </Link>
        ) : null}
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

      <section className="card admin-panel" aria-labelledby="directory-heading">
        <div className="admin-panel-heading">
          <div>
            <h2 id="directory-heading">User directory</h2>
            <p>{directory.pagination.total} accounts</p>
          </div>
        </div>
        <div className="admin-filters admin-filters-wide">
          <label>
            <span>Search users</span>
            <span className="admin-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setQuery((current) => ({ ...current, page: 1, q: event.target.value || undefined }));
                }}
                placeholder="Name, username, or email"
              />
            </span>
          </label>
          <label>
            <span>Role</span>
            <select
              value={query.role ?? ''}
              onChange={(event) =>
                setQuery((current) => ({
                  ...current,
                  page: 1,
                  role: event.target.value || undefined,
                }))
              }
            >
              <option value="">All roles</option>
              {roles.map((role) => (
                <option key={role.id} value={role.slug}>
                  {role.displayName}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Account status</span>
            <select
              value={query.status ?? ''}
              onChange={(event) =>
                setQuery((current) => ({
                  ...current,
                  page: 1,
                  status: (event.target.value || undefined) as DirectoryQuery['status'],
                }))
              }
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </select>
          </label>
          <label>
            <span>Verification</span>
            <select
              value={query.verification ?? ''}
              onChange={(event) =>
                setQuery((current) => ({
                  ...current,
                  page: 1,
                  verification: (event.target.value || undefined) as DirectoryQuery['verification'],
                }))
              }
            >
              <option value="">All verification states</option>
              <option value="member_verified">Verified members</option>
              <option value="member_unverified">Unverified members</option>
              <option value="email_verified">Email verified</option>
              <option value="email_unverified">Email not verified</option>
            </select>
          </label>
          <label>
            <span>Sort by</span>
            <select
              value={query.sort}
              onChange={(event) =>
                setQuery((current) => ({
                  ...current,
                  page: 1,
                  sort: event.target.value as DirectoryQuery['sort'],
                }))
              }
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="name_asc">Name A–Z</option>
              <option value="name_desc">Name Z–A</option>
            </select>
          </label>
        </div>

        {directoryLoading ? (
          <LoadingScreen message="Loading the user directory…" />
        ) : directory.items.length === 0 ? (
          <div className="empty-state">
            <p>No matching users were found.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Member</th>
                  <th scope="col">Registered</th>
                  <th scope="col">Role</th>
                  <th scope="col">Account</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {directory.items.map((item) => (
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
                          <small className={item.emailVerified ? 'admin-verified' : 'admin-unverified'}>
                            {item.emailVerified ? (
                              <>
                                <BadgeCheck size={13} /> Email verified
                              </>
                            ) : (
                              'Email not verified'
                            )}
                          </small>
                          {item.memberVerified ? (
                            <small className="admin-verified">
                              <BadgeCheck size={13} /> Verified member
                            </small>
                          ) : null}
                        </span>
                      </div>
                    </td>
                    <td>{displayDate(item.registeredAt)}</td>
                    <td>
                      <span className="admin-badge">{item.roleName ?? item.roleSlug ?? 'Unassigned'}</span>
                    </td>
                    <td>
                      <span
                        className={`admin-badge ${
                          item.accountStatus === 'SUSPENDED' ? 'admin-badge-danger' : 'admin-badge-success'
                        }`}
                      >
                        {item.accountStatus === 'SUSPENDED' ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void openUser(item)}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="admin-pagination" aria-label="User directory pages">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={directoryLoading || query.page <= 1}
            onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
          >
            Previous
          </button>
          <span>
            Page {query.page}
            {directory.pagination.totalPages ? ` of ${directory.pagination.totalPages}` : ''}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={directoryLoading || query.page >= directory.pagination.totalPages}
            onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
          >
            Next
          </button>
          <label className="admin-page-size">
            <span>Rows per page</span>
            <select
              value={query.limit}
              onChange={(event) =>
                setQuery((current) => ({
                  ...current,
                  page: 1,
                  limit: Number(event.target.value),
                }))
              }
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
        </div>
      </section>

      {selectedUser ? (
        <section className="card admin-panel" aria-labelledby="selected-user-heading">
          <div className="admin-panel-heading">
            <div>
              <h2 id="selected-user-heading">Manage member</h2>
              <p>{selectedUser.fullName ?? selectedUser.email ?? selectedUser.userId}</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedUser(null);
                setDetail(null);
              }}
            >
              Close
            </button>
          </div>

          {detailLoading ? (
            <LoadingScreen message="Loading member details…" />
          ) : (
            <>
              <div className="admin-user-summary">
                {selectedUser.avatarUrl ? (
                  <img className="admin-avatar admin-avatar-lg" src={selectedUser.avatarUrl} alt="" />
                ) : (
                  <span className="admin-avatar admin-avatar-lg admin-avatar-placeholder" aria-hidden="true">
                    <UserRound size={26} />
                  </span>
                )}
                <div className="admin-user-details">
                  <span>
                    <strong>Full name:</strong> {selectedUser.fullName ?? 'Not set'}
                  </span>
                  <span>
                    <strong>Username:</strong> {selectedUser.username ?? 'Not set'}
                  </span>
                  <span>
                    <strong>Email:</strong> {selectedUser.email ?? 'Unavailable'}
                  </span>
                  <span>
                    <strong>Registered:</strong> {displayDate(selectedUser.registeredAt)}
                  </span>
                  <span>
                    <strong>Last login:</strong> {displayDateTime(selectedUser.lastSignInAt)}
                  </span>
                  <span>
                    <strong>Account status:</strong>{' '}
                    {selectedUser.accountStatus === 'SUSPENDED' ? 'Suspended' : 'Active'}
                  </span>
                  <span>
                    <strong>Email verification:</strong>{' '}
                    {selectedUser.emailVerified ? 'Verified' : 'Not verified'}
                  </span>
                  <span>
                    <strong>Member verification:</strong>{' '}
                    {selectedUser.memberVerified ? 'Verified member' : 'Not verified'}
                  </span>
                  <span>
                    <strong>Assigned role:</strong>{' '}
                    {selectedUser.roleName ?? selectedUser.roleSlug ?? 'Unassigned'}
                  </span>
                  <span>
                    <strong>Profile completion:</strong> {selectedUser.profileCompletion}%
                  </span>
                </div>
              </div>

              {detail?.activeRestriction ? (
                <Alert variant="info">
                  <p>
                    Active account restriction: {detail.activeRestriction.reason}
                    {detail.activeRestriction.expiresAt
                      ? ` (expires ${displayDateTime(detail.activeRestriction.expiresAt)})`
                      : ' (no expiry)'}
                  </p>
                </Alert>
              ) : null}

              {detail && detail.interests.length > 0 ? (
                <div className="profile-section">
                  <h3>Interests</h3>
                  <ul className="chip-list">
                    {detail.interests.map((interest) => (
                      <li key={interest.id} className="chip">
                        {interest.name}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="admin-actions-grid">
                {can('users.edit') ? (
                  <form className="admin-form" onSubmit={handleProfileUpdate}>
                    <h3>Manage profile</h3>
                    <label>
                      <span>Full name</span>
                      <input
                        value={profileForm.fullName}
                        onChange={(event) =>
                          setProfileForm((current) => ({ ...current, fullName: event.target.value }))
                        }
                        maxLength={100}
                      />
                    </label>
                    <label>
                      <span>Username</span>
                      <input
                        value={profileForm.username}
                        onChange={(event) =>
                          setProfileForm((current) => ({ ...current, username: event.target.value }))
                        }
                        pattern="[a-zA-Z0-9_]{3,30}"
                        maxLength={30}
                      />
                    </label>
                    <label>
                      <span>Country</span>
                      <input
                        value={profileForm.country}
                        onChange={(event) =>
                          setProfileForm((current) => ({ ...current, country: event.target.value }))
                        }
                        maxLength={60}
                      />
                    </label>
                    <label>
                      <span>City</span>
                      <input
                        value={profileForm.city}
                        onChange={(event) =>
                          setProfileForm((current) => ({ ...current, city: event.target.value }))
                        }
                        maxLength={80}
                      />
                    </label>
                    <label>
                      <span>Occupation</span>
                      <input
                        value={profileForm.occupation}
                        onChange={(event) =>
                          setProfileForm((current) => ({
                            ...current,
                            occupation: event.target.value,
                          }))
                        }
                        maxLength={100}
                      />
                    </label>
                    <label>
                      <span>Bio</span>
                      <textarea
                        value={profileForm.bio}
                        onChange={(event) =>
                          setProfileForm((current) => ({ ...current, bio: event.target.value }))
                        }
                        maxLength={500}
                      />
                    </label>
                    <p className="field-hint">
                      This does not change the member’s privacy settings, interests, or profile
                      picture.
                    </p>
                    <button className="btn btn-primary" type="submit" disabled={saving}>
                      Save profile
                    </button>
                  </form>
                ) : null}

                {can('roles.assign') ? (
                  <form className="admin-form" onSubmit={handleRoleAssignment}>
                    <h3>Change role</h3>
                    <label>
                      <span>New role</span>
                      <select
                        value={assignmentRoleSlug}
                        onChange={(event) => setAssignmentRoleSlug(event.target.value)}
                      >
                        {visibleRoles.map((role) => (
                          <option key={role.id} value={role.slug} disabled={!mayAssign(role, permissions)}>
                            {role.displayName}
                            {!mayAssign(role, permissions) ? ' (not assignable)' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Reason for change</span>
                      <textarea
                        value={roleReason}
                        onChange={(event) => setRoleReason(event.target.value)}
                        minLength={3}
                        maxLength={500}
                        required
                      />
                    </label>
                    <label>
                      <span>Assignment expiry (optional)</span>
                      <input
                        type="datetime-local"
                        value={assignmentExpiresAt}
                        onChange={(event) => setAssignmentExpiresAt(event.target.value)}
                        disabled={assignmentRoleSlug === 'super_admin'}
                      />
                    </label>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={
                        saving ||
                        !roleReason.trim() ||
                        assignmentRoleSlug === selectedUser.roleSlug ||
                        !visibleRoles.some(
                          (role) => role.slug === assignmentRoleSlug && mayAssign(role, permissions),
                        )
                      }
                    >
                      {saving ? 'Saving…' : 'Save role'}
                    </button>
                  </form>
                ) : null}

                {can('users.verify') ? (
                  <form className="admin-form" onSubmit={handleVerification}>
                    <h3>Member verification</h3>
                    {verificationEligible ? (
                      <>
                        <p className="field-hint">
                          Current state:{' '}
                          {selectedUser.roleSlug === 'verified_member'
                            ? 'verified member'
                            : 'not verified'}
                        </p>
                        <label>
                          <span>Administrative note</span>
                          <textarea
                            value={verifyReason}
                            onChange={(event) => setVerifyReason(event.target.value)}
                            minLength={3}
                            maxLength={500}
                            required
                            placeholder="Why is verification granted or removed?"
                          />
                        </label>
                        <button
                          type="submit"
                          className={
                            selectedUser.roleSlug === 'verified_member'
                              ? 'btn btn-secondary'
                              : 'btn btn-primary'
                          }
                          disabled={saving || verifyReason.trim().length < 3}
                        >
                          {saving
                            ? 'Saving…'
                            : selectedUser.roleSlug === 'verified_member'
                              ? 'Remove verification'
                              : 'Approve verification'}
                        </button>
                      </>
                    ) : (
                      <p className="field-hint">
                        Verification can only be changed for accounts with the Member or Verified
                        Member role. Change the role first.
                      </p>
                    )}
                  </form>
                ) : null}

                {can('users.suspend') ? (
                  <div className="admin-form">
                    <h3>Account status</h3>
                    {selectedUser.accountStatus === 'ACTIVE' ? (
                      <label>
                        <span>Suspension reason</span>
                        <textarea
                          value={statusReason}
                          onChange={(event) => setStatusReason(event.target.value)}
                          minLength={3}
                          maxLength={500}
                        />
                      </label>
                    ) : (
                      <p>This account&#39;s active restrictions will be revoked when reactivated.</p>
                    )}
                    <button
                      type="button"
                      className={selectedUser.accountStatus === 'ACTIVE' ? 'btn btn-danger' : 'btn btn-primary'}
                      disabled={
                        saving || (selectedUser.accountStatus === 'ACTIVE' && statusReason.trim().length < 3)
                      }
                      onClick={() => void handleAccountStatus()}
                    >
                      {selectedUser.accountStatus === 'ACTIVE' ? 'Suspend account' : 'Reactivate account'}
                    </button>
                  </div>
                ) : null}

                {can('users.delete') ? (
                  <div className="admin-form admin-form-danger">
                    <h3>Deactivate account</h3>
                    {isSelf ? (
                      <p className="field-hint">You cannot deactivate your own account.</p>
                    ) : isProtectedSuperAdmin ? (
                      <p className="field-hint">
                        Super Admin accounts are protected and cannot be deactivated here.
                      </p>
                    ) : (
                      <>
                        <label>
                          <span>Reason for deactivation</span>
                          <textarea
                            value={deactivateReason}
                            onChange={(event) => setDeactivateReason(event.target.value)}
                            minLength={3}
                            maxLength={500}
                            placeholder="Describe why this account is being deactivated."
                          />
                        </label>
                        <p className="field-hint">
                          Soft delete: the account is blocked and the profile is hidden, but all
                          records and audit history are kept.
                        </p>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={saving || deactivateReason.trim().length < 3}
                          onClick={() => void handleDeactivate()}
                        >
                          {saving ? 'Working…' : 'Deactivate account'}
                        </button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="profile-section">
                <h3>Role and verification history</h3>
                {roleHistory.length ? (
                  <ol className="admin-history">
                    {roleHistory.map((entry) => (
                      <li key={entry.id}>
                        <strong>{entry.action.replaceAll('_', ' ')}</strong>
                        <span>
                          {entry.previousRole ? `${entry.previousRole} → ` : ''}
                          {entry.newRole}
                        </span>
                        <small>
                          {entry.reason} · {new Date(entry.createdAt).toLocaleString()}
                          {entry.expiresAt ? ` · Expires ${new Date(entry.expiresAt).toLocaleString()}` : ''}
                        </small>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="field-hint">
                    {can('roles.view')
                      ? 'No role or verification changes recorded.'
                      : 'You do not have permission to view role history.'}
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}
