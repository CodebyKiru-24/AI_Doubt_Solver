import {defineConfig,devices} from '@playwright/test';
export default defineConfig({
  testDir:'./e2e',timeout:30000,retries:process.env.CI?2:0,
  use:{baseURL:process.env.PLAYWRIGHT_BASE_URL||'http://127.0.0.1:5173',trace:'retain-on-failure'},
  projects:[{name:'chromium',use:{...devices['Desktop Chrome']}}, {name:'mobile',use:{...devices['Pixel 7']}}],
  webServer:process.env.PLAYWRIGHT_EXTERNAL_SERVER?undefined:{command:'npm run dev -- --host 127.0.0.1',url:'http://127.0.0.1:5173',reuseExistingServer:!process.env.CI,timeout:60000}
});
