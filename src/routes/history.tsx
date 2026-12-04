import { createFileRoute, redirect } from '@tanstack/react-router';

/** Old address: history now lives on the Account page. */
export const Route = createFileRoute('/history')({ beforeLoad: () => { throw redirect({ to: '/account', replace: true }); } });
