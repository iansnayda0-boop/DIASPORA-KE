import '../../styles/forms.css';

export default function LoadingScreen({ message = 'Loading…' }: { message?: string }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <span className="spinner spinner-dark" aria-hidden="true" />
      <p style={{ margin: 0 }}>{message}</p>
    </div>
  );
}
