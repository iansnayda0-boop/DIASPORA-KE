import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, KeyRound, ShieldCheck, Users } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import * as adminService from '../services/adminService';
import type { AdminOverview as AdminOverviewData } from '../types';
import '../../../styles/admin.css';

const EMPTY: AdminOverviewData = {
  users: { total: 0, emailVerified: 0, emailUnverified: 0, suspended: 0 },
  roleCounts: {},
  roles: { total: 0, active: 0, custom: 0 },
  permissions: { total: 0, modules: 0 },
  restrictions: { active: 0, account: 0, messaging: 0 },
  recentAudit: [],
};

export default function AdminOverview() {
  const { me } = useAuth();
  const permissions = me?.user.permissions ?? [];
  const can = (permission: string) => permissions.includes(permission);
  const [overview, setOverview] = useState<AdminOverviewData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    adminService
      .getOverview()
      .then((result) => {
        if (active) setOverview(result);
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'Could not load the overview.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const roleEntries = Object.entries(overview.roleCounts).sort((a, b) => b[1] - a[1]);

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>Administration</h1>
          <p>Platform status from the database. All counts are live.</p>
        </div>
      </div>

      {error ? (
        <Alert variant="error">
          <p>{error}</p>
        </Alert>
      ) : null}

      {loading ? (
        <LoadingScreen message="Loading platform overview…" />
      ) : (
        <>
          <section className="admin-stat-grid" aria-label="Account counts">
            <article className="card stat-card">
              <h2>
                <Users size={17} aria-hidden="true" /> Members
              </h2>
              <p>{overview.users.total}</p>
              <small>{overview.users.emailVerified} with a verified email</small>
            </article>
            <article className="card stat-card">
              <h2>
                <BadgeCheck size={17} aria-hidden="true" /> Role assignments
              </h2>
              <p>{roleEntries.reduce((total, entry) => total + entry[1], 0)}</p>
              <small>{overview.roles.total} roles defined</small>
            </article>
            <article className="card stat-card">
              <h2>
                <ShieldCheck size={17} aria-hidden="true" /> Active restrictions
              </h2>
              <p>{overview.restrictions.active}</p>
              <small>
                {overview.restrictions.account} account · {overview.restrictions.messaging} messaging
              </small>
            </article>
            <article className="card stat-card">
              <h2>
                <KeyRound size={17} aria-hidden="true" /> Permissions
              </h2>
              <p>{overview.permissions.total}</p>
              <small>{overview.permissions.modules} permission modules</small>
            </article>
          </section>

          <section className="card admin-panel" aria-labelledby="role-distribution-heading">
            <div className="admin-panel-heading">
              <div>
                <h2 id="role-distribution-heading">Members by role</h2>
                <p>Active assignments only. Expired assignments are excluded.</p>
              </div>
            </div>
            {roleEntries.length === 0 ? (
              <div className="empty-state">
                <p>No role assignments exist yet.</p>
              </div>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col">Role</th>
                      <th scope="col">Members</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roleEntries.map(([slug, count]) => (
                      <tr key={slug}>
                        <td>
                          <span className="admin-badge">{slug.replaceAll('_', ' ')}</span>
                        </td>
                        <td>{count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card admin-panel" aria-labelledby="quick-links-heading">
            <div className="admin-panel-heading">
              <div>
                <h2 id="quick-links-heading">Administration tools</h2>
                <p>Only the tools your permissions allow are shown.</p>
              </div>
            </div>
            <ul className="admin-link-list">
              {can('users.view') ? (
                <li>
                  <Link to="/admin/users">User management</Link>
                  <small>Search accounts, change roles, suspend or reactivate.</small>
                </li>
              ) : null}
              {can('roles.view') ? (
                <li>
                  <Link to="/admin/roles">Role management</Link>
                  <small>Create custom roles and configure their permissions.</small>
                </li>
              ) : null}
              {can('roles.view') ? (
                <li>
                  <Link to="/admin/permissions">Permission management</Link>
                  <small>Inspect the permission catalogue and its role grants.</small>
                </li>
              ) : null}
              {can('users.verify') ? (
                <li>
                  <Link to="/admin/verifications">Verification management</Link>
                  <small>Grant or revoke verified-member status.</small>
                </li>
              ) : null}
              {can('users.suspend') ? (
                <li>
                  <Link to="/admin/restrictions">Account restrictions</Link>
                  <small>Review active restrictions and reactivate accounts.</small>
                </li>
              ) : null}
              {can('audit.view') ? (
                <li>
                  <Link to="/admin/audit">Audit logs</Link>
                  <small>Read recorded role, permission and account changes.</small>
                </li>
              ) : null}
            </ul>
          </section>

          {can('audit.view') ? (
            <section className="card admin-panel" aria-labelledby="recent-audit-heading">
              <div className="admin-panel-heading">
                <div>
                  <h2 id="recent-audit-heading">Recent administrative activity</h2>
                  <p>The five latest audit events.</p>
                </div>
              </div>
              {overview.recentAudit.length === 0 ? (
                <div className="empty-state">
                  <p>No audit events are recorded.</p>
                </div>
              ) : (
                <ol className="admin-history">
                  {overview.recentAudit.map((item) => (
                    <li key={item.id}>
                      <strong>{item.action.replaceAll('_', ' ')}</strong>
                      <span>
                        {[item.targetType, item.targetId].filter(Boolean).join(': ') || 'No target'}
                      </span>
                      <small>
                        {new Date(item.createdAt).toLocaleString()} · Actor {item.actorId ?? 'system'}
                      </small>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
