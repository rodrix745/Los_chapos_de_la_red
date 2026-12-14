import { createFileRoute, Navigate } from '@tanstack/react-router';
import { FinLearnApp } from '../FinLearnApp';

function hasSessionToken(): boolean {
  if (typeof window === 'undefined') return false;
  return ['finlearn_access_token', 'finlearn_token', 'access_token', 'accessToken', 'token'].some(
    (k) => Boolean(localStorage.getItem(k) || sessionStorage.getItem(k))
  );
}

export const Route = createFileRoute('/')({
  component: IndexPage,
});

function IndexPage() {
  if (!hasSessionToken()) {
    return <Navigate to="/login" />;
  }
  return <FinLearnApp />;
}
