import { useEffect } from 'react';
import './LogoutConfirmation.css';

export default function LogoutConfirmation({ onCancel, onConfirm }) {
  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div className="logout-confirm__overlay" onClick={onCancel}>
      <section
        className="logout-confirm__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="logout-confirm-title"
        onClick={event => event.stopPropagation()}
      >
        <h2 id="logout-confirm-title">Log out?</h2>
        <p>Are you sure you want to log out?</p>
        <div className="logout-confirm__actions">
          <button type="button" className="logout-confirm__button" onClick={onCancel}>Cancel</button>
          <button type="button" className="logout-confirm__button logout-confirm__button--primary" onClick={onConfirm}>Log out</button>
        </div>
      </section>
    </div>
  );
}