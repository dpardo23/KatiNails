import { createFileRoute } from '@tanstack/react-router';
import { RecoverPage } from '../features/recover/RecoverPage.tsx';

export const Route = createFileRoute('/recover')({ component: RecoverPage });
