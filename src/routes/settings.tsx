import { createFileRoute, redirect } from '@tanstack/react-router';

/** Old address: settings now lives on the Account page. */
export const Route = createFileRoute('/settings')({ beforeLoad: () => { throw redirect({ to: '/account', replace: true }); } });
