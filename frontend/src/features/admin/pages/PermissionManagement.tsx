import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, Search } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import * as adminService from '../services/adminService';
import type { PermissionView, RoleView } from '../types';
import '../../../styles/admin.css';

export default function PermissionManagement() {
  const { me } = useAuth();
  const permissions = me?.user.permissions ?? [];
  const canManage = permissions.includes('permissions.manage');

  const [catalogue, setCatalogue] = useState<PermissionView[]>([]);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newPermissionSlug, setNewPermissionSlug] = useState('');
  const [newPermissionName, setNewPermissionName] = useState('');
  const [newPermissionDescription, setNewPermissionDescription] = useState('');
  const [newPermissionModule, setNewPermissionModule] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await adminService.listRoles();
      setCatalogue(result.permissions);
      setRoles(result.roles);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = catalogue.filter(
      (permission) =>
        !term ||
        permission.slug.includes(term) ||
        permission.displayName.toLowerCase().includes(term) ||
        permission.module.includes(term),
    );
    const modules = new Map<string, PermissionView[]>();
    for (const permission of filtered) {
      const list = modules.get(permission.module) ?? [];
      list.push(permission);
      modules.set(permission.module, list);
    }
    return [...modules.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [catalogue, search]);

  function rolesWith(slug: string): string[] {
    return roles
      .filter(
        (role) =>
          role.slug === 'super_admin' ||
          role.permissionSlugs.includes(slug),
      )
      .map((role) => role.displayName);
  }

  async function handleCreatePermission(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.savePermission({
        slug: newPermissionSlug.trim(),
        displayName: newPermissionName.trim(),
        description: newPermissionDescription.trim(),
        module: newPermissionModule.trim(),
      });
      setNewPermissionSlug('');
      setNewPermissionName('');
      setNewPermissionDescription('');
      setNewPermissionModule('');
      setNotice('Permission saved. It is not granted to any role automatically.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The permission could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>Permission management</h1>
          <p>The permission catalogue and the roles that hold each permission.</p>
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

      {canManage ? (
        <section className="card admin-panel" aria-labelledby="new-permission-heading">
          <div className="admin-panel-heading">
            <div>
              <h2 id="new-permission-heading">Add permission</h2>
              <p>New permissions start with no role grants.</p>
            </div>
          </div>
          <form className="admin-form" onSubmit={handleCreatePermission}>
            <label>
              <span>Permission slug</span>
              <input
                value={newPermissionSlug}
                onChange={(event) => setNewPermissionSlug(event.target.value)}
                placeholder="events.review"
                pattern="[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*"
                required
              />
            </label>
            <label>
              <span>Display name</span>
              <input
                value={newPermissionName}
                onChange={(event) => setNewPermissionName(event.target.value)}
                minLength={2}
                maxLength={80}
                required
              />
            </label>
            <label>
              <span>Module</span>
              <input
                value={newPermissionModule}
                onChange={(event) => setNewPermissionModule(event.target.value)}
                pattern="[a-z][a-z0-9_]*"
                required
              />
            </label>
            <label>
              <span>Description</span>
              <textarea
                value={newPermissionDescription}
                onChange={(event) => setNewPermissionDescription(event.target.value)}
                maxLength={500}
              />
            </label>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              Save permission
            </button>
          </form>
        </section>
      ) : null}

      <section className="card admin-panel" aria-labelledby="catalogue-heading">
        <div className="admin-panel-heading">
          <div>
            <h2 id="catalogue-heading">
              <KeyRound size={20} aria-hidden="true" /> Permission catalogue
            </h2>
            <p>{catalogue.length} permissions</p>
          </div>
        </div>

        <div className="admin-filters">
          <label>
            <span>Search permissions</span>
            <span className="admin-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={search}
                maxLength={100}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Slug, name or module"
              />
            </span>
          </label>
        </div>

        {loading ? (
          <LoadingScreen message="Loading permission catalogue…" />
        ) : grouped.length === 0 ? (
          <div className="empty-state">
            <p>No permissions match this search.</p>
          </div>
        ) : (
          <div className="admin-permission-groups">
            {grouped.map(([module, items]) => (
              <section key={module} className="admin-permission-group">
                <h3>{module}</h3>
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th scope="col">Permission</th>
                        <th scope="col">Description</th>
                        <th scope="col">Roles with this permission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((permission) => {
                        const holders = rolesWith(permission.slug);
                        return (
                          <tr key={permission.id}>
                            <td>
                              <strong>{permission.displayName}</strong>
                              <br />
                              <small>{permission.slug}</small>
                            </td>
                            <td>{permission.description || '—'}</td>
                            <td>
                              {holders.length === 0 ? (
                                <span className="admin-unverified">No role</span>
                              ) : (
                                holders.map((name) => (
                                  <span key={name} className="admin-badge">
                                    {name}
                                  </span>
                                ))
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
