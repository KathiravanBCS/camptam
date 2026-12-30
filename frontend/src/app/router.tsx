import { createBrowserRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AppLayout } from '@/components/layouts/app/AppLayout';
import { AuthLayout } from '@/components/layouts/auth/AuthLayout';
import { NotFoundPage } from '@/components/NotFoundPage';
import { PageLoader } from '@/components/PageLoader';

/** Sign-in and registration. */
const authRoutes: RouteObject[] = [
  {
    element: <AuthLayout />,
    hydrateFallbackElement: <PageLoader />,
    children: [
      {
        path: 'login',
        lazy: {
          Component: async () => (await import('@/features/auth/pages/LoginPage')).LoginPage,
        },
      },
      {
        path: 'register',
        lazy: {
          Component: async () => (await import('@/features/auth/pages/RegisterPage')).RegisterPage,
        },
      },
    ],
  },
];

const comingSoon = () => import('@/features/coming-soon/pages/comingSoonPages');

/** Everything behind sign-in. AppLayout sends signed-out visitors to /login. */
const appRoutes: RouteObject[] = [
  {
    path: '/',
    element: <AppLayout />,
    hydrateFallbackElement: <PageLoader />,
    children: [
      {
        index: true,
        lazy: {
          Component: async () =>
            (await import('@/features/dashboard/pages/DashboardPage')).DashboardPage,
        },
      },
      {
        path: 'contacts',
        lazy: {
          Component: async () =>
            (await import('@/features/contacts/pages/ContactsPage')).ContactsPage,
        },
      },
      {
        path: 'campaigns',
        lazy: {
          Component: async () =>
            (await import('@/features/campaigns/pages/CampaignsPage')).CampaignsPage,
        },
      },
      {
        path: 'templates',
        lazy: {
          Component: async () =>
            (await import('@/features/templates/pages/TemplatesPage')).TemplatesPage,
        },
      },
      {
        path: 'templates/new',
        lazy: {
          Component: async () =>
            (await import('@/features/templates/pages/TemplateEditorPage')).TemplateEditorPage,
        },
      },
      {
        path: 'templates/:id',
        lazy: {
          Component: async () =>
            (await import('@/features/templates/pages/TemplateEditorPage')).TemplateEditorPage,
        },
      },
      { path: 'inbox', lazy: { Component: async () => (await comingSoon()).InboxPage } },
      {
        path: 'settings',
        lazy: {
          Component: async () =>
            (await import('@/features/settings/pages/SettingsPage')).SettingsPage,
        },
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

const router = createBrowserRouter([...authRoutes, ...appRoutes]);

export function Router() {
  return <RouterProvider router={router} />;
}
