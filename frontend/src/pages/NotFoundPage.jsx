import useDocumentTitle from '../hooks/useDocumentTitle.js';
import { Link } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState.jsx';

export default function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <EmptyState icon="🧭" title="Page not found" message="This page doesn't exist.">
      <Link to="/" className="text-sm font-medium text-emerald-400 hover:underline">
        Back to matches
      </Link>
    </EmptyState>
  );
}
