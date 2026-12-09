/**
 * TLDS LIVE settings that are safe to keep in the code (they are not secrets).
 *
 * DRIVE_SCRIPT_URL: the "Web app URL" of the TLDS Google Apps Script (Deploy -> Manage deployments -> Copy).
 * It must end in /exec. Paste it between the quotes below, save, then push to GitHub.
 * (A VITE_DRIVE_SCRIPT_URL variable on Netlify or in .env, if set, is used instead.)
 */
export const DRIVE_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbytR-rfJIwIHvkzaWMTdX0orQUNkNtl1VKNXUu0gERR50JAHS901BqkeURGULozUQsb/exec';
