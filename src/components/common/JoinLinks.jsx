import { useSite } from '../../services/site';

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.5-.3Z" /></svg>
);
const TelegramIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M21.9 4.3 18.7 19.5c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2 1.8 11.7c-1-.3-1-1 .2-1.5L20.5 3.1c.9-.3 1.6.2 1.4 1.2Z" /></svg>
);

/** WhatsApp and Telegram buttons, set by admins in Admin, Site settings. Shows nothing until a link is saved. */
export default function JoinLinks({ dark = false, title = 'Join our groups' }) {
  const { whatsappUrl, telegramUrl } = useSite();
  if (!whatsappUrl && !telegramUrl) return null;
  return (
    <div className={`join-links ${dark ? 'dark' : ''}`}>
      {title && <h3>{title}</h3>}
      <div className="join-row">
        {whatsappUrl && <a className="join-btn wa" href={whatsappUrl} target="_blank" rel="noreferrer noopener"><WhatsAppIcon /> WhatsApp</a>}
        {telegramUrl && <a className="join-btn tg" href={telegramUrl} target="_blank" rel="noreferrer noopener"><TelegramIcon /> Telegram</a>}
      </div>
    </div>
  );
}
