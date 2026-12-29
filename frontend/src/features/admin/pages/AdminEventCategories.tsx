import { useEffect, useState, type FormEvent } from 'react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import * as adminService from '../services/adminService';
import type { AdminEventCategory } from '../services/adminService';
import '../../../styles/admin.css';
import '../../../styles/discovery.css';

export default function AdminEventCategories() {
  const [categories, setCategories] = useState<AdminEventCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('100');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setError(null);
    const result = await adminService.listEventCategories();
    setCategories(result.categories);
  };

  useEffect(() => {
    load()
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : 'Event categories could not be loaded.');
      })
      .finally(() => setLoading(false));
  }, []);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.saveEventCategory(
        slug.trim().toLowerCase(),
        { name: name.trim(), sortOrder: Number(sortOrder) || 100, isActive: true },
        true,
      );
      setSlug('');
      setName('');
      setSortOrder('100');
      setNotice('Event category created.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The category could not be created.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (category: AdminEventCategory) => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await adminService.saveEventCategory(
        category.slug,
        { name: category.name, sortOrder: category.sortOrder, isActive: !category.isActive },
        false,
      );
      setNotice(`${category.name} is now ${category.isActive ? 'inactive' : 'active'}.`);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The category could not be updated.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingScreen message="Loading event categories…" />;

  return (
    <section>
      <div className="page-heading">
        <div>
          <h1>Event categories</h1>
          <p>Create, rename and deactivate the categories members choose when creating events.</p>
        </div>
      </div>

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}

      <form className="card form" onSubmit={(event) => void create(event)}>
        <h2>Add a category</h2>
        <div className="form-row">
          <div className="field">
            <label className="field-label" htmlFor="cat-slug">Slug</label>
            <input id="cat-slug" className="input" placeholder="diaspora-business" pattern="[a-z0-9-]{2,40}" value={slug} onChange={(e) => setSlug(e.target.value)} required />
            <p className="field-hint">Lower-case letters, numbers and hyphens only.</p>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="cat-name">Name</label>
            <input id="cat-name" className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="cat-sort">Sort order</label>
            <input id="cat-sort" className="input" type="number" min={0} max={999} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          </div>
        </div>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Create category'}</button>
        </div>
      </form>

      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="admin-table">
          <thead>
            <tr><th>Order</th><th>Name</th><th>Slug</th><th>Events</th><th>Status</th><th>Action</th></tr>
          </thead>
          <tbody>
            {categories.map((category) => (
              <tr key={category.slug}>
                <td>{category.sortOrder}</td>
                <td>{category.name}</td>
                <td><code>{category.slug}</code></td>
                <td>{category.eventCount}</td>
                <td>{category.isActive ? 'Active' : 'Inactive'}</td>
                <td>
                  <button type="button" className="btn btn-secondary btn-small" disabled={saving} onClick={() => void toggleActive(category)}>
                    {category.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
