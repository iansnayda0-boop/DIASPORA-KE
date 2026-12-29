import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Alert from '../../../components/feedback/Alert';
import LoadingScreen from '../../../components/feedback/LoadingScreen';
import EventForm from '../components/EventForm';
import * as eventService from '../services/eventService';
import type { CreateEventInput, EventCategory, EventSummary } from '../types';
import '../events.css';

export default function EventFormPage() {
  const { id } = useParams<{ id: string }>();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [categories, setCategories] = useState<EventCategory[]>([]);
  const [initial, setInitial] = useState<EventSummary | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageNotice, setImageNotice] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<'poster' | 'cover' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    const categoriesPromise = eventService.listEventCategories(controller.signal);
    const eventPromise = id ? eventService.getEvent(id, controller.signal) : Promise.resolve(null);
    Promise.all([categoriesPromise, eventPromise])
      .then(([cats, event]) => {
        if (controller.signal.aborted) return;
        setCategories(cats);
        if (event) {
          if (!event.viewer.canManage) {
            setLoadError('Only the organiser or a community organiser can edit this event.');
          } else {
            setInitial(event);
          }
        }
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(caught instanceof Error ? caught.message : 'The event form could not be loaded.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [id]);

  const handleSubmit = async (input: CreateEventInput) => {
    setSubmitting(true);
    setError(null);
    try {
      if (editing && id) {
        // A blank meeting link means "keep the stored link" on edit.
        const patch = { ...input };
        if (!patch.onlineMeetingUrl) delete patch.onlineMeetingUrl;
        const updated = await eventService.updateEvent(id, patch);
        setInitial(updated);
        navigate(`/events/${id}`, { replace: false });
      } else {
        const created = await eventService.createEvent(input);
        navigate(`/events/${created.id}/edit`, { replace: true });
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The event could not be saved.');
    } finally {
      setSubmitting(false);
    }
  };

  const uploadImage = async (kind: 'poster' | 'cover', file: File | undefined) => {
    if (!file || !id) return;
    setUploading(kind);
    setImageError(null);
    setImageNotice(null);
    try {
      const updated = await eventService.uploadEventImage(id, kind, file);
      setInitial(updated);
      setImageNotice(`${kind === 'poster' ? 'Poster' : 'Cover image'} uploaded.`);
    } catch (caught) {
      setImageError(caught instanceof Error ? caught.message : 'The image could not be uploaded.');
    } finally {
      setUploading(null);
    }
  };

  if (loading) return <LoadingScreen message="Loading event form…" />;
  if (loadError) {
    return (
      <section className="card empty-state-card">
        <h1>Event form unavailable</h1>
        <p>{loadError}</p>
        <Link to="/events" className="btn btn-secondary">Back to events</Link>
      </section>
    );
  }

  return (
    <>
      <Link to={editing ? `/events/${id}` : '/events'} className="back-link">
        <ArrowLeft size={16} aria-hidden="true" /> {editing ? 'Back to event' : 'Back to events'}
      </Link>
      <div className="page-heading">
        <div>
          <h1>{editing ? 'Edit event' : 'Create event'}</h1>
          <p>Events can be in-person, online or hybrid. Times are stored in UTC with the event time zone.</p>
        </div>
      </div>

      {editing && initial ? (
        <section className="card event-image-panel">
          <h2>Event images</h2>
          {imageNotice ? <Alert variant="success">{imageNotice}</Alert> : null}
          {imageError ? <Alert variant="error">{imageError}</Alert> : null}
          {initial.posterUrl ? <img src={initial.posterUrl} alt="Event poster" className="event-image-preview" loading="lazy" /> : null}
          <div className="form-row">
            <div className="field">
              <label className="field-label" htmlFor="event-poster-upload">Poster or cover image (JPEG, PNG or WebP, up to 4 MB)</label>
              <input
                id="event-poster-upload"
                className="input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading !== null}
                onChange={(event) => void uploadImage('poster', event.target.files?.[0])}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="event-cover-upload">Wide cover image (up to 8 MB)</label>
              <input
                id="event-cover-upload"
                className="input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading !== null}
                onChange={(event) => void uploadImage('cover', event.target.files?.[0])}
              />
            </div>
          </div>
        </section>
      ) : null}

      <EventForm
        categories={categories}
        initial={initial}
        submitting={submitting}
        error={error}
        onSubmit={handleSubmit}
      />
    </>
  );
}
