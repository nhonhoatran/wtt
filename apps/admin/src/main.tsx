import '@ant-design/v5-patch-for-react-19';
import '@refinedev/antd/dist/reset.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { setApiBase } from './api/http-client';
import { setApiUrlBase } from './api/api-url';
import { setPublicSiteUrl } from './api/public-site-url';
import { App } from './app';
import { initAdminErrorTracking, reportAdminError } from './error-tracking';
import { loadRuntimeConfig } from './runtime-config';

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

void loadRuntimeConfig().then((config) => {
  setApiBase(config.API_BASE_PATH);
  setApiUrlBase(config.API_BASE_PATH);
  setPublicSiteUrl(config.PUBLIC_SITE_URL);
  void initAdminErrorTracking(config.ERROR_TRACKING_DSN, config.APP_ENV);
  // React 19 hands render errors to these callbacks; setting them replaces its default console report.
  createRoot(root, {
    onUncaughtError: (error) => {
      console.error(error);
      reportAdminError(error);
    },
    onCaughtError: (error) => {
      console.error(error);
      reportAdminError(error);
    },
  }).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
