import {test,expect} from '@playwright/test';
test('AI_Doubt_Solver branding is visible on login',async({page})=>{
  await page.goto('/login');
  await expect(page.getByText('AI_Doubt_Solver').first()).toBeVisible();
  await expect(page.getByRole('button',{name:/sign in/i})).toBeVisible();
});
test('student registration shows guardian email and consent review',async({page})=>{
  await page.goto('/register');
  await expect(page.getByText('Guardian email (required)')).toBeVisible();
  await expect(page.getByText(/administrator approves/i)).toBeVisible();
});
test('guardian confirmation page detects absent token',async({page})=>{
  await page.goto('/guardian-confirm');
  await expect(page.getByText(/link missing/i)).toBeVisible();
});
