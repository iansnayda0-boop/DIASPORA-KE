import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Shield } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import { useAuth } from '../../../context/AuthContext';
import * as adminService from '../services/adminService';
import type { PermissionView, RoleView } from '../types';
import '../../../styles/admin.css';

const PROTECTED_PERMISSION_SLUGS = new Set([
  'roles.create',
  'roles.edit',
  'roles.delete',
  'roles.assign_admin',
  'roles.assign_super_admin',
  'roles.assign_custom',
  'permissions.manage',
]);

export default function RoleManagement() {
  const { me } = useAuth();
  const permissions = me?.user.permissions ?? [];
  const can = (permission: string) => permissions.includes(permission);

  const [roles, setRoles] = useState<RoleView[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionView[]>([]);
  const [selectedRoleSlug, setSelectedRoleSlug] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newRoleSlug, setNewRoleSlug] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDescription, setNewRoleDescription] = useState('');
  const [editingRoleName, setEditingRoleName] = useState('');
  const [editingRoleDescription, setEditingRoleDescription] = useState('');
  const [editingRoleActive, setEditingRoleActive] = useState(true);

  const selectedRole = useMemo(
    () => roles.find((role) => role.slug === selectedRoleSlug) ?? null,
    [roles, selectedRoleSlug],
  );
  const editablePermissions = useMemo(
    () =>
      allPermissions.filter(
        (permission) =>
          !PROTECTED_PERMISSION_SLUGS.has(permission.slug) ||
          selectedRole?.slug === 'super_admin',
      ),
    [allPermissions, selectedRole?.slug],
  );

  const loadRoles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await adminService.listRoles();
      setRoles(result.roles);
      setAllPermissions(result.permissions);
      setSelectedRoleSlug((current) => current || result.roles[0]?.slug || '');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load roles and permissions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  useEffect(() => {
    if (!selectedRole) return;
    setEditingRoleName(selectedRole.displayName);
    setEditingRoleDescription(selectedRole.description);
    setEditingRoleActive(selectedRole.isActive);
  }, [selectedRole]);

  async function handleCreateRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.createRole({
        slug: newRoleSlug.trim(),
        displayName: newRoleName.trim(),
        description: newRoleDescription.trim(),
      });
      setNewRoleSlug('');
      setNewRoleName('');
      setNewRoleDescription('');
      setNotice('Custom role created. Configure its permissions before assigning it.');
      setSelectedRoleSlug(newRoleSlug.trim());
      await loadRoles();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The role could not be created.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRole) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.updateRole(selectedRole.slug, {
        displayName: editingRoleName.trim(),
        description: editingRoleDescription.trim(),
        isActive: editingRoleActive,
      });
      setNotice('Role details saved.');
      await loadRoles();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The role could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRole() {
    if (!selectedRole || selectedRole.isSystem) return;
    if (!window.confirm(`Permanently delete the custom role "${selectedRole.displayName}"?`)) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.deleteRole(selectedRole.slug);
      setNotice('Custom role deleted.');
      setSelectedRoleSlug('');
      await loadRoles();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The role could not be deleted.');
    } finally {
      setSaving(false);
    }
  }

  function togglePermission(slug: string) {
    if (!selectedRole || selectedRole.slug === 'super_admin') return;
    const permissionSlugs = new Set(selectedRole.permissionSlugs);
    if (permissionSlugs.has(slug)) permissionSlugs.delete(slug);
    else permissionSlugs.add(slug);
    setRoles((current) =>
      current.map((role) =>
        role.slug === selectedRole.slug ? { ...role, permissionSlugs: [...permissionSlugs] } : role,
      ),
    );
  }

  async function handleSavePermissions() {
    if (!selectedRole || selectedRole.slug === 'super_admin') return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.setRolePermissions(selectedRole.slug, selectedRole.permissionSlugs);
      setNotice(`Permissions saved for ${selectedRole.displayName}.`);
      await loadRoles();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The permission grants could not be saved.');
      await loadRoles();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="page-heading">
        <div>
          <h1>Role management</h1>
          <p>System roles are protected from deletion and privilege escalation.</p>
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

      {loading ? (
        <LoadingScreen message="Loading role definitions…" />
      ) : (
        <section className="card admin-panel" aria-labelledby="role-heading">
          <div className="admin-panel-heading">
            <div>
              <h2 id="role-heading">
                <Shield size={20} aria-hidden="true" /> Roles and permission grants
              </h2>
              <p>{roles.length} roles defined. Protected permissions cannot be granted to custom roles.</p>
            </div>
          </div>

          <div className="admin-role-grid">
            {can('roles.create') ? (
              <form className="admin-form" onSubmit={handleCreateRole}>
                <h3>Create custom role</h3>
                <label>
                  <span>Role slug</span>
                  <input
                    value={newRoleSlug}
                    onChange={(event) => setNewRoleSlug(event.target.value)}
                    pattern="[a-z][a-z0-9_]{1,39}"
                    required
                  />
                </label>
                <label>
                  <span>Display name</span>
                  <input
                    value={newRoleName}
                    onChange={(event) => setNewRoleName(event.target.value)}
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
                <label>
                  <span>Description</span>
                  <textarea
                    value={newRoleDescription}
                    onChange={(event) => setNewRoleDescription(event.target.value)}
                    maxLength={500}
                  />
                </label>
                <button className="btn btn-primary" type="submit" disabled={saving}>
                  Create role
                </button>
              </form>
            ) : null}

            {can('permissions.manage') ? (
              <div className="admin-form admin-permission-editor">
                <h3>Configure role</h3>
                <label>
                  <span>Role</span>
                  <select
                    value={selectedRoleSlug}
                    onChange={(event) => setSelectedRoleSlug(event.target.value)}
                  >
                    {roles.map((role) => (
                      <option key={role.id} value={role.slug}>
                        {role.displayName}
                        {role.isActive ? '' : ' (inactive)'}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedRole ? (
                  <>
                    <form className="admin-role-edit" onSubmit={handleSaveRole}>
                      <label>
                        <span>Display name</span>
                        <input
                          value={editingRoleName}
                          onChange={(event) => setEditingRoleName(event.target.value)}
                          minLength={2}
                          maxLength={80}
                          required
                        />
                      </label>
                      <label>
                        <span>Description</span>
                        <textarea
                          value={editingRoleDescription}
                          onChange={(event) => setEditingRoleDescription(event.target.value)}
                          maxLength={500}
                        />
                      </label>
                      {!selectedRole.isSystem ? (
                        <label className="admin-checkbox">
                          <input
                            type="checkbox"
                            checked={editingRoleActive}
                            onChange={(event) => setEditingRoleActive(event.target.checked)}
                          />
                          <span>Role active</span>
                        </label>
                      ) : null}
                      {can('roles.edit') ? (
                        <button className="btn btn-secondary" type="submit" disabled={saving}>
                          Save role details
                        </button>
                      ) : null}
                      {can('roles.delete') && !selectedRole.isSystem ? (
                        <button
                          className="btn btn-danger"
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteRole()}
                        >
                          Delete custom role
                        </button>
                      ) : null}
                    </form>
                    <fieldset className="admin-permission-list">
                      <legend>Effective permissions</legend>
                      {selectedRole.slug === 'super_admin' ? (
                        <p>Super Admin has every permission. This system grant cannot be removed.</p>
                      ) : (
                        editablePermissions.map((permission) => {
                          const checked = selectedRole.permissionSlugs.includes(permission.slug);
                          const isProtected = PROTECTED_PERMISSION_SLUGS.has(permission.slug);
                          return (
                            <label key={permission.id} className="admin-checkbox">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isProtected}
                                onChange={() => togglePermission(permission.slug)}
                              />
                              <span>
                                <strong>{permission.displayName}</strong>
                                <small>
                                  {permission.slug} · {permission.module}
                                </small>
                              </span>
                            </label>
                          );
                        })
                      )}
                      {selectedRole.slug !== 'super_admin' ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={saving}
                          onClick={() => void handleSavePermissions()}
                        >
                          Save permission grants
                        </button>
                      ) : null}
                    </fieldset>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      )}
    </div>
  );
}
