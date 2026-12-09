import { driveLinks } from '../../services/driveStorage';

/** Google Drive's own player, used when a Drive file cannot be streamed into the app's player. */
export default function DrivePreview({ id, video, title }) {
  return (
    <div className={`drive-preview ${video ? 'video' : 'audio'}`}>
      <iframe src={driveLinks(id).preview} title={title || 'Media'} allow="autoplay; fullscreen" allowFullScreen loading="lazy" />
      <a className="small muted" href={driveLinks(id).view} target="_blank" rel="noreferrer">Open in Google Drive</a>
    </div>
  );
}
