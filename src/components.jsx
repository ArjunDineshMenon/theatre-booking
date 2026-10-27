import { useEffect, useRef } from 'react';
import { X, Film, Star } from 'lucide-react';
export function Modal({ children, onClose, wide = false, title }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? 'modal-wide' : ''}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="modal-inner">
        <button className="icon-button modal-close" aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export function Poster({ movie, ...props }) {
  return (
    <img
      src={movie.poster}
      alt={`${movie.title} poster`}
      loading="lazy"
      {...props}
      onError={(e) => {
        e.currentTarget.onerror = null;
        e.currentTarget.src = '/poster-fallback.svg';
      }}
    />
  );
}
export function Rating({ value }) {
  return (
    <span className="rating">
      <Star size={12} fill="currentColor" />
      {value.toFixed(1)} <span>/10</span>
    </span>
  );
}
export function Empty({ title, children }) {
  return (
    <div className="empty">
      <Film size={32} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}
export function ErrorMessage({ children }) {
  return children ? (
    <div role="alert" className="error-message">
      {children}
    </div>
  ) : null;
}
